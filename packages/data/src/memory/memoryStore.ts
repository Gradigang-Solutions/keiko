import {
  projections as defaultProjections,
  PROJECTION_VERSION,
  type IndexedField,
  type IndexedTable,
  inRange,
  type RangedField,
  type RangedTable,
  type JsonValue,
  upcastEvent,
  type KeikoEvent,
  type StoredEvent,
  type Projection,
  type Row,
  type BackupInfo,
  type DeviceStore,
  type StoreChange,
  type TableName,
  type ReadTables,
  type Store,
  type DeviceTransaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'

type Tables = { [T in TableName]?: Map<string, Row<T>> }
/** A scratch store's own rows over its base: a row, or `DELETED` where it removed one. */
type Changes = { [T in TableName]?: Map<string, Row<T> | typeof DELETED> }
type Overlay = Map<TableName, Map<string, unknown>>

const DELETED = Symbol('deleted')

/** Rows whose `field` equals `value`. (A real backend answers from an index.) */
function matching<R>(rows: R[], field: string, value: string | null): R[] {
  return rows.filter((row) => (row as Record<string, unknown>)[field] === value)
}

/** Rows whose `field` is in `[from, to)`. (A real backend answers from an ordered index.) */
function ranged<R>(rows: R[], field: string, bounds: { from?: number; to?: number }): R[] {
  return rows.filter((row) =>
    inRange((row as Record<string, unknown>)[field], bounds.from, bounds.to),
  )
}

/** Rows and events are plain JSON by design, so a JSON round-trip is a full copy. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** A copy that can change without touching `tables` (rows are never mutated in place). */
function copyTables(tables: Tables): Tables {
  const copy: Tables = {}
  for (const name of Object.keys(tables) as TableName[]) {
    copy[name] = new Map(tables[name] as Map<string, unknown>) as never
  }
  return copy
}

const isConfirmed = (event: StoredEvent) => event.seq !== null

export interface MemoryStoreOptions {
  projections?: readonly Projection[]
  /** The version the tables count as built with (to simulate an older app's store). */
  projectionVersion?: number
  /** Where a listener's error goes; by default it's rethrown outside the commit. */
  onListenerError?: (error: unknown) => void
  /**
   * Tables to read through to: rows this store hasn't written come from `under` (a scratch store
   * over a device's base tables). Its own writes, deletions included, stay here.
   */
  under?: ReadTables
}

/** What a database backend keeps on disk; anything else in a store is lost on restart. */
interface Storage {
  log: StoredEvent[]
  tables: Tables
  baseTables: Tables
  outbox: JsonValue[]
  meta: Map<string, JsonValue>
  backups: Map<string, { info: BackupInfo; events: StoredEvent[]; outbox: JsonValue[] }>
  version: number | null
}

/** Internal options. */
interface ScratchOptions extends MemoryStoreOptions {
  /** Lets the device store that made a scratch store read its own rows. */
  expose?: (get: () => Changes) => void
  /** Opens over this storage (see `reopenMemoryStore`). */
  storage?: Storage
}

/** Each store's storage, for `reopenMemoryStore`. */
const storages = new WeakMap<Store, () => Storage>()

/**
 * A second instance on the same storage, as an app restart opens a database again: it gets the
 * persisted state (log, tables, base tables, outbox, meta, backups) and nothing held in memory.
 */
export function reopenMemoryStore(
  store: Store,
  options: Omit<MemoryStoreOptions, 'under'> = {},
): DeviceStore {
  const storage = storages.get(store)
  if (!storage) throw new Error('Not a memory store')
  const reopenOptions: ScratchOptions = { ...options, storage: storage() }
  return createMemoryStore(reopenOptions)
}

/** Each scratch store's own rows, for the device store that made it (see `rebase`). */
const scratchChanges = new WeakMap<Store, () => Changes>()

/** The in-memory `Store`: backs `createTestApp()` and serves as the reference implementation. */
export function createMemoryStore(options: MemoryStoreOptions = {}): DeviceStore {
  const projections = options.projections ?? defaultProjections
  const under = options.under
  const stored = (options as ScratchOptions).storage
  /** With `under`, maps also hold `DELETED` where this store removed a row it reads through to. */
  let tables: Tables = stored?.tables ?? {}
  /** The projection of the confirmed events alone (see `DeviceStore`). */
  let baseTables: Tables = stored?.baseTables ?? {}
  /** The log as written: each event exactly as appended, at its original version. */
  let log: StoredEvent[] = stored?.log ?? []
  let lastHlc: string | undefined
  let version: number | null = stored?.version ?? options.projectionVersion ?? PROJECTION_VERSION
  const outbox: JsonValue[] = stored?.outbox ?? []
  const meta = stored?.meta ?? new Map<string, JsonValue>()
  const backups: Storage['backups'] = stored?.backups ?? new Map()
  const listeners = new Set<(change: StoreChange) => void>()
  const onListenerError =
    options.onListenerError ??
    // Reported as an unhandled rejection, outside the commit.
    ((error: unknown) => void Promise.reject(error))
  let queue: Promise<unknown> = Promise.resolve()
  ;(options as ScratchOptions).expose?.(() => tables as Changes)

  /** Runs `op` after every queued transaction, rebuild and write. */
  function serial<T>(op: () => Promise<T> | T): Promise<T> {
    const next = queue.then(op)
    queue = next.catch(() => undefined)
    return next
  }

  function notify(change: StoreChange) {
    for (const listener of listeners) {
      try {
        listener(change)
      } catch (error) {
        // The commit stands: a broken subscriber must not turn it into a failure.
        onListenerError(error)
      }
    }
  }

  /** Saves events and outbox (the current ones, or those given) as a backup. */
  const saveBackup = (info: BackupInfo, from = { log, outbox }) =>
    backups.set(info.id, {
      info: { ...info },
      events: from.log.map(clone),
      outbox: from.outbox.map(clone),
    })

  const noteHlc = (event: StoredEvent) => {
    if (lastHlc === undefined || event.meta.hlc > lastHlc) lastHlc = event.meta.hlc
  }

  function table<T extends TableName>(from: Tables, name: T): Map<string, Row<T>> {
    return (from[name] ??= new Map()) as Map<string, Row<T>>
  }

  /** Projects `events` straight into `target` (callers pass a copy when they may fail). */
  async function project(target: Tables, events: readonly StoredEvent[]): Promise<Tables> {
    const direct: WriteTables = {
      async get<T extends TableName>(name: T, id: string) {
        const row = table(target, name).get(id)
        return row === undefined ? undefined : clone(row)
      },
      async all<T extends TableName>(name: T) {
        return [...table(target, name).values()].map((row) => clone(row))
      },
      async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
        return matching(await direct.all(name), field, value)
      },
      async range<T extends RangedTable>(
        name: T,
        field: RangedField<T>,
        bounds: { from?: number; to?: number },
      ) {
        return ranged(await direct.all(name), field, bounds)
      },
      async put<T extends TableName>(name: T, row: Row<T>) {
        table(target, name).set(row.id, clone(row))
      },
      async delete<T extends TableName>(name: T, id: string) {
        table(target, name).delete(id)
      },
    }
    for (const event of events) {
      const valid = upcastEvent(event)
      for (const projection of projections) {
        if (projection.handles.includes(valid.type)) await projection.apply(valid, direct)
      }
    }
    return target
  }

  const committed = {
    async get<T extends TableName>(name: T, id: string): Promise<Row<T> | undefined> {
      const row = table(tables, name).get(id) as Row<T> | typeof DELETED | undefined
      if (row === DELETED) return undefined
      if (row === undefined) return under?.get(name, id)
      return clone(row)
    },
    async all<T extends TableName>(name: T): Promise<Row<T>[]> {
      const own = table(tables, name) as Map<string, Row<T> | typeof DELETED>
      const merged = new Map<string, Row<T> | typeof DELETED>(
        under ? (await under.all(name)).map((row) => [row.id, row]) : [],
      )
      for (const [id, row] of own) merged.set(id, row)
      return [...merged.values()]
        .filter((row): row is Row<T> => row !== DELETED)
        .map((row) => clone(row))
    },
    async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
      // Asks the base for its matches rather than reading its whole table (a database answers
      // from its index); only this store's own rows are scanned.
      return overUnder(
        name,
        under ? await under.where(name, field, value) : [],
        (row) => matching([row], field, value).length > 0,
      )
    },
    async range<T extends RangedTable>(
      name: T,
      field: RangedField<T>,
      bounds: { from?: number; to?: number },
    ) {
      return overUnder(
        name,
        under ? await under.range(name, field, bounds) : [],
        (row) => ranged([row], field, bounds).length > 0,
      )
    },
  }

  /** `fromUnder` overlaid with this store's own rows that pass `keep`, cloned once. */
  function overUnder<T extends TableName>(
    name: T,
    fromUnder: readonly Row<T>[],
    keep: (row: Row<T>) => boolean,
  ): Row<T>[] {
    const own = table(tables, name) as Map<string, Row<T> | typeof DELETED>
    const result: Row<T>[] = fromUnder.filter((row) => !own.has(row.id))
    for (const row of own.values()) if (row !== DELETED && keep(row)) result.push(clone(row))
    return result
  }

  async function run<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    { dryRun = false }: TransactionOptions,
  ): Promise<TransactionResult<R>> {
    const overlay: Overlay = new Map()
    /** Upcast, for projections and callers; `written` is what the log keeps. */
    const appended: KeikoEvent[] = []
    const written: StoredEvent[] = []
    const enqueued: JsonValue[] = []
    const changed = new Set<TableName>()
    const pending = (name: TableName) => {
      let rows = overlay.get(name)
      if (!rows) overlay.set(name, (rows = new Map()))
      return rows
    }

    const writable: WriteTables = {
      async get<T extends TableName>(name: T, id: string) {
        const rows = overlay.get(name)
        if (rows?.has(id)) {
          const row = rows.get(id)
          return row === DELETED ? undefined : (clone(row) as Row<T>)
        }
        return committed.get(name, id)
      },
      async all<T extends TableName>(name: T) {
        const merged = new Map<string, unknown>(
          (await committed.all(name)).map((row) => [row.id, row]),
        )
        for (const [id, row] of overlay.get(name) ?? []) {
          if (row === DELETED) merged.delete(id)
          else merged.set(id, row)
        }
        return [...merged.values()].map((row) => clone(row) as Row<T>)
      },
      async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
        return matching(await writable.all(name), field, value)
      },
      async range<T extends RangedTable>(
        name: T,
        field: RangedField<T>,
        bounds: { from?: number; to?: number },
      ) {
        return ranged(await writable.all(name), field, bounds)
      },
      async put<T extends TableName>(name: T, row: Row<T>) {
        pending(name).set(row.id, clone(row))
        changed.add(name)
      },
      async delete<T extends TableName>(name: T, id: string) {
        pending(name).set(id, DELETED)
        changed.add(name)
      },
    }

    const tx: DeviceTransaction = {
      get: writable.get,
      all: writable.all,
      where: writable.where,
      range: writable.range,
      appended,
      enqueue(entry) {
        enqueued.push(clone(entry))
      },
      async append(event) {
        const valid = upcastEvent(event)
        for (const projection of projections) {
          if (projection.handles.includes(valid.type)) await projection.apply(valid, writable)
        }
        appended.push(clone(valid))
        // As written, unknown fields included: history is never rewritten (data.md §5).
        written.push(clone(event))
      },
    }

    // Writes stay in the overlay until here, so the callback may await anything meanwhile.
    const result = await fn(tx)
    if (!dryRun) {
      for (const [name, rows] of overlay) {
        const target = table(tables, name) as Map<string, unknown>
        for (const [id, row] of rows) {
          // Over `under`, a removal is kept as a marker so the row doesn't read through again.
          if (row === DELETED && !under) target.delete(id)
          else target.set(id, row)
        }
      }
      for (const event of written) {
        log.push(event)
        noteHlc(event)
      }
      for (const item of enqueued) outbox.push(item)
      if (appended.length > 0) notify({ events: [...appended], tables: changed })
    }
    return { result, events: [...appended] }
  }

  /** The base tables, live and read-only. */
  const baseView: ReadTables = {
    async get(name, id) {
      const row = table(baseTables, name).get(id)
      return row === undefined ? undefined : clone(row)
    },
    async all(name) {
      return [...table(baseTables, name).values()].map((row) => clone(row))
    },
    async where(name, field, value) {
      return matching(await baseView.all(name), field, value)
    },
    async range<T extends RangedTable>(
      name: T,
      field: RangedField<T>,
      bounds: { from?: number; to?: number },
    ) {
      return ranged(await baseView.all(name), field, bounds)
    },
  }

  /** A store over the base tables (or nothing) that holds only its own writes. */
  function scratchStore({ empty = false }: { empty?: boolean } = {}): DeviceStore {
    let changes: (() => Changes) | undefined
    const scratchOptions: ScratchOptions = {
      projections,
      ...(empty ? {} : { under: baseView }),
      onListenerError,
      expose: (get) => (changes = get),
    }
    const scratch = createMemoryStore(scratchOptions)
    scratchChanges.set(scratch, () => changes?.() ?? {})
    return scratch
  }

  /** Swaps in a new log and tables, after everything that can fail has run. */
  function replace(next: { log: StoredEvent[]; tables: Tables; base: Tables }) {
    log = next.log
    tables = next.tables
    baseTables = next.base
    lastHlc = undefined
    for (const event of log) noteHlc(event)
    notify({ events: [], tables: new Set(Object.keys(tables) as TableName[]), reset: true })
  }

  for (const event of log) noteHlc(event)

  const store: DeviceStore = {
    ...committed,
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    base: () => baseView,
    scratch: (scratchOptions) => scratchStore(scratchOptions),
    rebase(build, { scratch, backup }) {
      return serial(async () => {
        const written = scratchChanges.get(scratch)?.()
        if (!written) throw new Error('rebase takes a store made by this store’s scratch()')
        // The rows the current pending events changed, found again from the events themselves
        // (they're few): nothing to keep in step, nothing lost when the app restarts.
        const pending = log.filter((event) => !isConfirmed(event))
        const probe = scratchStore()
        await probe.transaction(async (tx) => {
          for (const event of pending) await tx.append(event)
        })
        const previouslyPending = scratchChanges.get(probe)!()
        const contents = build({
          outbox: outbox.map(clone),
          meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
        })
        const remote = contents.remote.map(clone)
        const local = contents.local.map(clone)
        for (const event of local) upcastEvent(event)
        // Built aside: until the swap, readers see the old tables, and a failure changes nothing.
        const base = await project(contents.fromScratch ? {} : copyTables(baseTables), remote)
        const confirmed = contents.fromScratch ? [] : log.filter(isConfirmed)
        // The delta: rows the old pending events changed go back to the new base, then the rows
        // the scratch store wrote (remote + replayed pending) go on top. (A database backend
        // writes just these rows; the copy here only keeps the old tables readable meanwhile.)
        const nextTables = contents.fromScratch ? {} : copyTables(tables)
        const set = (name: TableName, id: string, row: unknown) => {
          const rows = table(nextTables, name) as Map<string, unknown>
          if (row === undefined || row === DELETED) rows.delete(id)
          else rows.set(id, row)
        }
        if (!contents.fromScratch) {
          for (const name of Object.keys(previouslyPending) as TableName[]) {
            for (const id of previouslyPending[name]!.keys())
              set(name, id, table(base, name).get(id))
          }
        }
        for (const name of Object.keys(written) as TableName[]) {
          for (const [id, row] of written[name]!) set(name, id, row)
        }
        const next = { log: [...confirmed, ...remote, ...local], tables: nextTables, base }
        if (backup) saveBackup(backup)
        outbox.length = 0
        for (const item of contents.outbox.map(clone)) outbox.push(item)
        meta.clear()
        for (const [key, value] of Object.entries(contents.meta)) meta.set(key, clone(value))
        replace(next)
      })
    },
    rebuild(build, rebuildOptions = {}) {
      return serial(async () => {
        const contents = await build({
          events: log.map(clone),
          outbox: outbox.map(clone),
          meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
        })
        const events = contents.events.map(clone)
        const next = {
          log: events,
          tables: await project({}, events),
          base: await project({}, events.filter(isConfirmed)),
        }
        if (rebuildOptions.backup) saveBackup(rebuildOptions.backup)
        outbox.length = 0
        for (const item of contents.outbox.map(clone)) outbox.push(item)
        meta.clear()
        for (const [key, value] of Object.entries(contents.meta)) meta.set(key, clone(value))
        replace(next)
      })
    },
    rebuildProjections(nextVersion) {
      return serial(async () => {
        const next = {
          log,
          tables: await project({}, log),
          base: await project({}, log.filter(isConfirmed)),
        }
        version = nextVersion
        replace(next)
      })
    },
    async projectionVersion() {
      return version
    },
    acceptPushed(accepted, { runIds, meta: metaPatch = {} }) {
      return serial(async () => {
        const base = await project(copyTables(baseTables), accepted)
        const byId = new Map(accepted.map((event) => [event.id, event]))
        log = log.map((event) => {
          const pushed = byId.get(event.id)
          return pushed ? clone(pushed) : event
        })
        baseTables = base
        const done = new Set(runIds)
        const kept = outbox.filter((entry) => !done.has((entry as { runId?: string }).runId ?? ''))
        outbox.length = 0
        for (const item of kept) outbox.push(item)
        for (const [key, value] of Object.entries(metaPatch)) meta.set(key, clone(value))
      })
    },
    async outbox() {
      return outbox.map(clone)
    },
    contents() {
      return serial(() => ({
        events: log.map(clone),
        outbox: outbox.map(clone),
        meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
      }))
    },
    async meta(key) {
      const value = meta.get(key)
      return value === undefined ? undefined : clone(value)
    },
    setMeta(key, value) {
      return serial(() => {
        if (value === undefined) meta.delete(key)
        else meta.set(key, clone(value))
      })
    },
    backup(info) {
      return serial(() => {
        saveBackup(info)
      })
    },
    async backups() {
      return [...backups.values()].map((b) => ({ ...b.info }))
    },
    async readBackup(id) {
      const b = backups.get(id)
      return b ? { events: b.events.map(clone), outbox: b.outbox.map(clone) } : undefined
    },
    deleteBackup(id) {
      return serial(() => {
        backups.delete(id)
      })
    },
    async events() {
      return log.map((event) => clone(event))
    },
    async lastHlc() {
      return lastHlc
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  // Rows and events are never changed in place, so copying the containers is a full copy.
  storages.set(store, () => ({
    log: [...log],
    tables: copyTables(tables),
    baseTables: copyTables(baseTables),
    outbox: [...outbox],
    meta: new Map(meta),
    backups: new Map(backups),
    version,
  }))
  return store
}
