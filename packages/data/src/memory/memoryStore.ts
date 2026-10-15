import { compare, DELETED, RowTable } from './rowTable.ts'
import {
  reportError,
  projections as defaultProjections,
  type IndexedField,
  type IndexedTable,
  type RangeIndex,
  type RangeOptions,
  tableRanges,
  type RangedTable,
  type JsonValue,
  upcastEvent,
  type KeikoEvent,
  type StoredEvent,
  type Projection,
  type Row,
  type BackupInfo,
  type DeviceStore,
  type ScratchRow,
  type ScratchStore,
  type StoreChange,
  type TableName,
  type ReadTables,
  type Store,
  type DeviceTransaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'

type Tables = { [T in TableName]?: RowTable }

/** Rows and events are plain JSON by design, so a JSON round-trip is a full copy. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** A copy that can change without touching `tables` (rows are never mutated in place). */
function copyTables(tables: Tables): Tables {
  const copy: Tables = {}
  for (const name of Object.keys(tables) as TableName[]) copy[name] = tables[name]!.copy(name)
  return copy
}

function table(from: Tables, name: TableName): RowTable {
  return (from[name] ??= new RowTable(name))
}

const copies = <R>(rows: Iterable<{ id: string }>) => [...rows].map((row) => clone(row) as R)

/**
 * Reads `upper` over `lower`: rows `upper` holds (or removed) win, the rest come from `lower`.
 * Each read asks `lower` the same question (a lookup, a range), never for its whole table.
 */
function layered(upper: (name: TableName) => RowTable, lower?: ReadTables): ReadTables {
  const below = <R extends { id: string }>(name: TableName, rows: readonly R[]) => {
    const own = upper(name)
    return rows.filter((row) => !own.has(row.id))
  }
  return {
    async get<T extends TableName>(name: T, id: string) {
      const entry = upper(name).get(id)
      if (entry === DELETED) return undefined
      if (entry === undefined) return lower?.get(name, id)
      return clone(entry) as Row<T>
    },
    async getMany<T extends TableName>(name: T, ids: readonly string[]) {
      const own = upper(name)
      const missing = ids.filter((id) => own.get(id) === undefined)
      const found = new Map<string, Row<T> | undefined>()
      if (lower && missing.length > 0) {
        const rows = await lower.getMany(name, missing)
        missing.forEach((id, i) => found.set(id, rows[i]))
      }
      return ids.map((id) => {
        const entry = own.get(id)
        if (entry === DELETED) return undefined
        return entry === undefined ? found.get(id) : (clone(entry) as Row<T>)
      })
    },
    async all<T extends TableName>(name: T) {
      const rows = lower ? below(name, await lower.all(name)) : []
      return [...rows, ...copies<Row<T>>(upper(name).live())]
    },
    async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
      const rows = lower ? below(name, await lower.where(name, field, value)) : []
      return [...rows, ...copies<Row<T>>(upper(name).lookup(field, value))]
    },
    async range<T extends RangedTable>(name: T, index: RangeIndex<T>, options: RangeOptions) {
      const def = (tableRanges[name] as Record<string, { prefix?: string; field: string }>)[index]!
      const own = upper(name)
      const mine = own.ordered(def, options)
      // Rows below that this layer holds or removed don't count: page on until `limit` is met.
      const theirs: Row<T>[] = []
      let after = options.after
      for (;;) {
        if (!lower) break
        const page = await lower.range(name, index, { ...options, ...(after ? { after } : {}) })
        for (const row of page) if (!own.has(row.id)) theirs.push(row)
        const last = page.at(-1)
        if (options.limit === undefined || page.length < options.limit || !last) break
        if (theirs.length >= options.limit) break
        after = { value: (last as Record<string, unknown>)[def.field] as number, id: last.id }
      }
      const value = (row: { id: string }) => (row as Record<string, unknown>)[def.field] as number
      const rows = [...theirs, ...copies<Row<T>>(mine)].toSorted((a, b) =>
        compare(value(a), a.id, value(b), b.id),
      )
      return options.limit === undefined ? rows : rows.slice(0, options.limit)
    },
  }
}

/** Writes straight into `target` (callers pass a copy when they may fail). */
function direct(target: Tables): WriteTables {
  return {
    ...layered((name) => table(target, name)),
    async put(name, row) {
      table(target, name).set(row.id, clone(row))
    },
    async delete(name, id) {
      table(target, name).delete(id)
    },
  }
}

const isConfirmed = (event: StoredEvent) => event.seq !== null

/** Writes held in memory over `under` (see `createOverlay`). */
export interface Overlay extends WriteTables {
  /** The rows written, in no particular order; `row` null where one was removed. */
  written(): ScratchRow[]
}

/**
 * Writes held in memory, read over `under` (or nothing): a database backend's buffer for a
 * transaction or a rebuild, written to the database in one step afterwards.
 */
export function createOverlay(under?: ReadTables): Overlay {
  const own: Tables = {}
  return {
    ...layered((name) => table(own, name), under),
    async put(name, row) {
      table(own, name).set(row.id, clone(row))
    },
    async delete(name, id) {
      table(own, name).set(id, DELETED)
    },
    written() {
      const rows: ScratchRow[] = []
      for (const name of Object.keys(own) as TableName[]) {
        for (const [id, row] of own[name]!.entries()) {
          rows.push({ table: name, id, row: row === DELETED ? null : (row as never) })
        }
      }
      return rows
    },
  }
}

export interface MemoryStoreOptions {
  projections?: readonly Projection[]
  /** The versions the tables count as built with (to simulate an older app's store). */
  projectionVersions?: Record<string, number>
  /** Where a listener's error goes; by default it's logged (`reportError`), outside the commit. */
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
  versions: Record<string, number>
  /** Fetched server events not rebased yet (`DeviceStore.stage`). */
  stage: StoredEvent[]
}

/** Internal options. */
interface InternalOptions extends MemoryStoreOptions {
  /** Opens over this storage (see `reopenMemoryStore`). */
  storage?: Storage
}

/** A staged scratch store's server state and the stage it was built from (`stagedScratch`). */
const stagedScratches = new WeakMap<
  ScratchStore,
  { remote: Tables; events: StoredEvent[]; empty: boolean }
>()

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
  return openMemoryStore({ ...options, storage: storage() })
}

/** The in-memory `Store`: backs `createTestApp()` and serves as the reference implementation. */
export function createMemoryStore(options: MemoryStoreOptions = {}): DeviceStore {
  return openMemoryStore(options)
}

/**
 * A scratch store (`DeviceStore.scratch`) for a database backend: in memory, reading through to
 * `under` (the backend's base tables), or to nothing.
 */
export function createScratchStore(
  under: ReadTables | undefined,
  options: Pick<MemoryStoreOptions, 'projections' | 'onListenerError'> = {},
): ScratchStore {
  return openMemoryStore({ ...options, ...(under ? { under } : {}) })
}

/** A memory store; as a scratch store (`under` the base tables), `written` is its own writes. */
function openMemoryStore(options: InternalOptions): ScratchStore {
  const projections = options.projections ?? defaultProjections
  const under = options.under
  const stored = (options as InternalOptions).storage
  /** With `under`, maps also hold `DELETED` where this store removed a row it reads through to. */
  let tables: Tables = stored?.tables ?? {}
  /** The projection of the confirmed events alone (see `DeviceStore`). */
  let baseTables: Tables = stored?.baseTables ?? {}
  /** The log as written: each event exactly as appended, at its original version. */
  let log: StoredEvent[] = stored?.log ?? []
  let lastHlc: string | undefined
  let versions: Record<string, number> =
    stored?.versions ??
    options.projectionVersions ??
    Object.fromEntries(projections.map((projection) => [projection.name, projection.version]))
  const outbox: JsonValue[] = stored?.outbox ?? []
  const meta = stored?.meta ?? new Map<string, JsonValue>()
  const backups: Storage['backups'] = stored?.backups ?? new Map()
  let stage: StoredEvent[] = stored?.stage ?? []
  /** Ids in the log, to refuse one stored already (derived from the log, so never out of step). */
  let ids = new Set(log.map((event) => event.id))
  const listeners = new Set<(change: StoreChange) => void>()
  const onListenerError = options.onListenerError ?? reportError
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

  /** Projects `events` straight into `target` (callers pass a copy when they may fail). */
  async function project(target: Tables, events: readonly StoredEvent[]): Promise<Tables> {
    const writer = direct(target)
    for (const event of events) {
      const valid = upcastEvent(event)
      for (const projection of projections) {
        if (projection.handles.includes(valid.type)) await projection.apply(valid, writer)
      }
    }
    return target
  }

  /** With `under`, `tables` also holds `DELETED` where this store removed a row below. */
  const committed = layered((name) => table(tables, name), under)

  async function run<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    { dryRun = false, run: projectionRun }: TransactionOptions,
  ): Promise<TransactionResult<R>> {
    const overlay: Tables = {}
    /** Upcast, for projections and callers; `written` is what the log keeps. */
    const appended: KeikoEvent[] = []
    const written: StoredEvent[] = []
    const enqueued: JsonValue[] = []
    const changed = new Set<TableName>()

    const writable: WriteTables = {
      ...layered((name) => table(overlay, name), committed),
      async put(name, row) {
        table(overlay, name).set(row.id, clone(row))
        changed.add(name)
      },
      async delete(name, id) {
        table(overlay, name).set(id, DELETED)
        changed.add(name)
      },
    }

    const tx: DeviceTransaction = {
      get: writable.get,
      getMany: writable.getMany,
      all: writable.all,
      where: writable.where,
      range: writable.range,
      appended,
      enqueue(entry) {
        enqueued.push(clone(entry))
      },
      async append(event) {
        if (ids.has(event.id) || written.some((w) => w.id === event.id)) {
          throw new Error(`Event ${event.id} is already stored`)
        }
        const valid = upcastEvent(event)
        for (const projection of projections) {
          if (projection.handles.includes(valid.type)) {
            await projection.apply(valid, writable, projectionRun)
          }
        }
        appended.push(clone(valid))
        // As written, unknown fields included: history is never rewritten (data.md §5).
        written.push(clone(event))
      },
    }

    // Writes stay in the overlay until here, so the callback may await anything meanwhile.
    const result = await fn(tx)
    if (!dryRun) {
      for (const name of Object.keys(overlay) as TableName[]) {
        const target = table(tables, name)
        for (const [id, row] of overlay[name]!.entries()) {
          // Over `under`, a removal is kept as a marker so the row doesn't read through again.
          if (row === DELETED && !under) target.delete(id)
          else target.set(id, row)
        }
      }
      for (const event of written) {
        log.push(event)
        ids.add(event.id)
        noteHlc(event)
      }
      for (const item of enqueued) outbox.push(item)
      if (appended.length > 0) notify({ events: [...appended], tables: changed })
    }
    return { result, events: [...appended] }
  }

  /** The base tables, live and read-only. */
  const baseView = layered((name) => table(baseTables, name))

  /** A store over the base tables (or nothing) that holds only its own writes. */
  function scratchStore({ empty = false }: { empty?: boolean } = {}): ScratchStore {
    return openMemoryStore({ projections, ...(empty ? {} : { under: baseView }), onListenerError })
  }

  /** Swaps in a new log and tables, after everything that can fail has run. */
  function replace(next: { log: StoredEvent[]; tables: Tables; base: Tables }) {
    log = next.log
    tables = next.tables
    baseTables = next.base
    ids = new Set(log.map((event) => event.id))
    lastHlc = undefined
    for (const event of log) noteHlc(event)
    notify({ events: [], tables: new Set(Object.keys(tables) as TableName[]), reset: true })
  }

  for (const event of log) noteHlc(event)

  const store: ScratchStore = {
    ...committed,
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    base: () => baseView,
    scratch: (scratchOptions) => scratchStore(scratchOptions),
    stagedScratch({ empty = false, onProgress } = {}) {
      return serial(async () => {
        const events = stage.map(clone)
        onProgress?.({ done: 0, total: events.length })
        const remote = await project(empty ? {} : copyTables(baseTables), events)
        onProgress?.({ done: events.length, total: events.length })
        const scratch = openMemoryStore({
          projections,
          under: layered((name) => table(remote, name)),
          onListenerError,
        })
        stagedScratches.set(scratch, { remote, events, empty })
        return scratch
      })
    },
    rebase(build, { scratch, backup }) {
      return serial(async () => {
        const written = await scratch.written()
        const staged = stagedScratches.get(scratch)
        // The rows the current pending events changed, found again from the events themselves
        // (they're few): nothing to keep in step, nothing lost when the app restarts.
        const pending = log.filter((event) => !isConfirmed(event))
        const probe = scratchStore()
        await probe.transaction(async (tx) => {
          for (const event of pending) await tx.append(event)
        })
        const previouslyPending = (await probe.written()).rows
        const contents = build({
          outbox: outbox.map(clone),
          meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
        })
        if (staged && staged.empty !== contents.fromScratch) {
          throw new Error('A staged scratch store over nothing rebases a new epoch, and only it')
        }
        // What the scratch store appended: server events (with a seq), then the pending ones; a
        // staged one's server events are the stage's.
        const remote = [...(staged?.events ?? []), ...written.events.filter(isConfirmed)].map(clone)
        const local = written.events.filter((event) => !isConfirmed(event)).map(clone)
        if (!contents.fromScratch) {
          // A pending event can come back confirmed (a push whose reply was lost); a confirmed one
          // can't come again.
          const pendingIds = new Set(pending.map((event) => event.id))
          const again = remote.find((event) => ids.has(event.id) && !pendingIds.has(event.id))
          if (again) throw new Error(`Event ${again.id} is already stored`)
        }
        // Built aside: until the swap, readers see the old tables, and a failure changes nothing.
        const base = staged
          ? copyTables(staged.remote)
          : await project(contents.fromScratch ? {} : copyTables(baseTables), remote)
        const confirmed = contents.fromScratch ? [] : log.filter(isConfirmed)
        // The delta: rows the old pending events changed go back to the new base, then the rows
        // the scratch store wrote (remote + replayed pending) go on top. (A database backend
        // writes just these rows; the copy here only keeps the old tables readable meanwhile.)
        // A staged scratch store read through to the new base: the tables are it, and its rows.
        const nextTables = staged
          ? copyTables(staged.remote)
          : contents.fromScratch
            ? {}
            : copyTables(tables)
        const set = (name: TableName, id: string, row: ReturnType<RowTable['get']>) => {
          if (row === undefined || row === DELETED) table(nextTables, name).delete(id)
          else table(nextTables, name).set(id, row)
        }
        if (!contents.fromScratch && !staged) {
          for (const { table: name, id } of previouslyPending) {
            set(name, id, table(base, name).get(id))
          }
        }
        for (const { table: name, id, row } of written.rows) set(name, id, row ?? undefined)
        const next = { log: [...confirmed, ...remote, ...local], tables: nextTables, base }
        // The pending changes only: the confirmed history is on the server.
        if (backup) saveBackup(backup, { log: pending, outbox })
        const applied = new Set(remote.map((event) => event.id))
        stage = stage.filter((event) => !applied.has(event.id))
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
        stage = []
        outbox.length = 0
        for (const item of contents.outbox.map(clone)) outbox.push(item)
        meta.clear()
        for (const [key, value] of Object.entries(contents.meta)) meta.set(key, clone(value))
        replace(next)
      })
    },
    rebuildProjections(names, { onProgress = () => {} } = {}) {
      return serial(async () => {
        const first = projections.findIndex((projection) => names.includes(projection.name))
        // Those after the first that read other tables come along: they may read its tables.
        const chosen = projections.filter(
          (projection, i) =>
            names.includes(projection.name) || (first >= 0 && i > first && projection.rebuild),
        )
        const rebuilt = async (from: Tables, events: readonly StoredEvent[]) => {
          const target = copyTables(from)
          for (const projection of chosen) {
            for (const name of projection.tables) delete target[name]
          }
          const writer = direct(target)
          const replaying = chosen.filter((projection) => !projection.rebuild)
          for (let i = 0; i < events.length; i++) {
            const valid = upcastEvent(events[i]!)
            for (const projection of replaying) {
              if (projection.handles.includes(valid.type)) await projection.apply(valid, writer)
            }
            if ((i + 1) % 10_000 === 0) onProgress({ done: i + 1, total: events.length })
          }
          if (replaying.length > 0) onProgress({ done: events.length, total: events.length })
          for (const projection of chosen) await projection.rebuild?.(writer, onProgress)
          return target
        }
        const next = {
          log,
          tables: await rebuilt(tables, log),
          base: await rebuilt(baseTables, log.filter(isConfirmed)),
        }
        versions = {
          ...versions,
          ...Object.fromEntries(chosen.map((projection) => [projection.name, projection.version])),
        }
        replace(next)
      })
    },
    async projectionVersions() {
      return { ...versions }
    },
    acceptPushed(accepted, { runIds, meta: metaPatch = {} }) {
      return serial(async () => {
        // The oldest pending runs and events, in order: the base moves by what the server has,
        // never past something it doesn't. (Outbox entries are opaque: matched by `runId` only.)
        const oldestRuns = outbox.slice(0, runIds.length) as { runId?: string }[]
        const oldestEvents = log.filter((event) => event.seq === null).slice(0, accepted.length)
        if (
          oldestRuns.some((entry, i) => entry.runId !== runIds[i]) ||
          oldestEvents.some((event, i) => event.id !== accepted[i]!.id) ||
          oldestEvents.length !== accepted.length
        ) {
          throw new Error('acceptPushed takes the oldest pending runs and events, in order')
        }
        const base = await project(copyTables(baseTables), accepted)
        const byId = new Map(accepted.map((event) => [event.id, event]))
        log = log.map((event) => {
          const pushed = byId.get(event.id)
          return pushed ? clone(pushed) : event
        })
        baseTables = base
        const confirmedNow = new Set(accepted.map((event) => event.id))
        stage = stage.filter((event) => !confirmedNow.has(event.id))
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
    stage(events) {
      return serial(() => {
        let end = stage.at(-1)
        for (const event of events) {
          if (
            event.seq === null ||
            (end && (event.seq !== end.seq! + 1 || event.epoch !== end.epoch))
          ) {
            throw new Error(`Event ${event.id} doesn't follow the stage (seq ${end?.seq ?? '-'})`)
          }
          end = event
        }
        for (const event of events) stage.push(clone(event))
      })
    },
    async staged({ after, limit }) {
      // Contiguous seqs: the one after `after` is at a known offset.
      const first = stage[0]?.seq ?? 0
      const from = after === undefined ? 0 : Math.max(0, after - first + 1)
      return stage.slice(from, from + limit).map(clone)
    },
    async stageEnd() {
      const last = stage.at(-1)
      return last ? { seq: last.seq!, epoch: last.epoch } : null
    },
    clearStage() {
      return serial(() => {
        stage = []
      })
    },
    async log({ offset, limit }) {
      return log.slice(offset, offset + limit).map(clone)
    },
    logSize() {
      return serial(() => ({ events: log.length, outbox: outbox.map(clone) }))
    },
    confirmLog(count, epoch, build) {
      return serial(async () => {
        if (count > log.length) throw new Error(`The log holds fewer than ${count} events`)
        const contents = build({
          outbox: outbox.map(clone),
          meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
        })
        const confirmed = log
          .slice(0, count)
          .map((event, i) => ({ ...clone(event), seq: i + 1, epoch }))
        const pendingAfter = log.slice(count).map((event) => ({ ...clone(event), seq: null }))
        const next = {
          log: [...confirmed, ...pendingAfter],
          tables,
          base: await project({}, confirmed),
        }
        stage = []
        outbox.length = 0
        for (const item of contents.outbox.map(clone)) outbox.push(item)
        meta.clear()
        for (const [key, value] of Object.entries(contents.meta)) meta.set(key, clone(value))
        replace(next)
      })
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
    // A scratch store's own rows (`DELETED` over what it reads through to) and its log.
    async written() {
      const rows: ScratchRow[] = []
      for (const name of Object.keys(tables) as TableName[]) {
        for (const [id, row] of tables[name]!.entries()) {
          rows.push({ table: name, id, row: row === DELETED ? null : (clone(row) as never) })
        }
      }
      return { rows, events: log.map(clone) }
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
    versions: { ...versions },
    stage: [...stage],
  }))
  return store
}
