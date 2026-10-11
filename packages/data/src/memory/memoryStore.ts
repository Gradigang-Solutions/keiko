import {
  projections as defaultProjections,
  PROJECTION_VERSION,
  tableNames,
  type IndexedField,
  type IndexedTable,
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
  type TableContents,
  type DeviceTransaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'

type Tables = { [T in TableName]?: Map<string, Row<T>> }
type Overlay = Map<TableName, Map<string, unknown>>

const DELETED = Symbol('deleted')

/** Rows whose `field` equals `value`. (A real backend answers from an index.) */
function matching<R>(rows: R[], field: string, value: string | null): R[] {
  return rows.filter((row) => (row as Record<string, unknown>)[field] === value)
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

function tablesFrom(rows: TableContents): Tables {
  const tables: Tables = {}
  for (const name of tableNames) {
    const list = rows[name]
    if (list?.length) tables[name] = new Map(list.map((row) => [row.id, clone(row)])) as never
  }
  return tables
}

const isConfirmed = (event: StoredEvent) => event.seq !== null

export interface MemoryStoreOptions {
  projections?: readonly Projection[]
  /** Starting tables (no log): the base a sync rebase replays on. */
  tables?: TableContents
  /** The version the tables count as built with (to simulate an older app's store). */
  projectionVersion?: number
  /** Where a listener's error goes; by default it's rethrown outside the commit. */
  onListenerError?: (error: unknown) => void
}

/** The in-memory `Store`: backs `createTestApp()` and serves as the reference implementation. */
export function createMemoryStore(options: MemoryStoreOptions = {}): DeviceStore {
  const projections = options.projections ?? defaultProjections
  let tables: Tables = tablesFrom(options.tables ?? {})
  /** The projection of the confirmed events alone (see `DeviceStore`). */
  let baseTables: Tables = {}
  /** The log as written: each event exactly as appended, at its original version. */
  let log: StoredEvent[] = []
  let lastHlc: string | undefined
  let version: number | null = options.projectionVersion ?? PROJECTION_VERSION
  const outbox: JsonValue[] = []
  const meta = new Map<string, JsonValue>()
  const backups = new Map<
    string,
    { info: BackupInfo; events: StoredEvent[]; outbox: JsonValue[] }
  >()
  const listeners = new Set<(change: StoreChange) => void>()
  const onListenerError =
    options.onListenerError ??
    // Reported as an unhandled rejection, outside the commit.
    ((error: unknown) => void Promise.reject(error))
  let queue: Promise<unknown> = Promise.resolve()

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

  async function rowsOf(source: { all<T extends TableName>(name: T): Promise<Row<T>[]> }) {
    const rows: TableContents = {}
    for (const name of tableNames) rows[name] = (await source.all(name)) as never
    return tablesFrom(rows)
  }

  const committed = {
    async get<T extends TableName>(name: T, id: string) {
      const row = table(tables, name).get(id)
      return row === undefined ? undefined : clone(row)
    },
    async all<T extends TableName>(name: T) {
      return [...table(tables, name).values()].map((row) => clone(row))
    },
    async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
      return matching(await committed.all(name), field, value)
    },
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
        const merged = new Map<string, unknown>(table(tables, name))
        for (const [id, row] of overlay.get(name) ?? []) {
          if (row === DELETED) merged.delete(id)
          else merged.set(id, row)
        }
        return [...merged.values()].map((row) => clone(row) as Row<T>)
      },
      async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
        return matching(await writable.all(name), field, value)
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
          if (row === DELETED) target.delete(id)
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

  /** Swaps in a new log and tables, after everything that can fail has run. */
  function replace(next: { log: StoredEvent[]; tables: Tables; base: Tables }) {
    log = next.log
    tables = next.tables
    baseTables = next.base
    lastHlc = undefined
    for (const event of log) noteHlc(event)
    notify({ events: [], tables: new Set(Object.keys(tables) as TableName[]), reset: true })
  }

  return {
    ...committed,
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    async base() {
      const rows: TableContents = {}
      for (const name of tableNames) {
        const list = baseTables[name]
        if (list?.size) rows[name] = [...list.values()].map(clone) as never
      }
      return rows
    },
    rebase(build, { projected, backup }) {
      return serial(async () => {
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
        const next = {
          log: [...confirmed, ...remote, ...local],
          tables: await rowsOf(projected),
          base,
        }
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
}
