import {
  projections as defaultProjections,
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
  type DeviceTransaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'

type Tables = { [T in TableName]: Map<string, Row<T>> }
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

export interface MemoryStoreOptions {
  projections?: readonly Projection[]
}

/** The in-memory `Store`: backs `createTestApp()` and serves as the reference implementation. */
export function createMemoryStore(options: MemoryStoreOptions = {}): DeviceStore {
  const projections = options.projections ?? defaultProjections
  const tables = {} as Tables
  /** The log as written: each event at its original version. */
  const log: StoredEvent[] = []
  const outbox: JsonValue[] = []
  const meta = new Map<string, JsonValue>()
  const backups = new Map<
    string,
    { info: BackupInfo; events: StoredEvent[]; outbox: JsonValue[] }
  >()
  /** Runs `op` after every queued transaction, rebuild and write. */
  function serial<T>(op: () => Promise<T> | T): Promise<T> {
    const next = queue.then(op)
    queue = next.catch(() => undefined)
    return next
  }
  /** Saves events and outbox (the current ones, or those given) as a backup. */
  const saveBackup = (info: BackupInfo, from = { log, outbox }) =>
    backups.set(info.id, {
      info: { ...info },
      events: from.log.map(clone),
      outbox: from.outbox.map(clone),
    })
  const listeners = new Set<(change: StoreChange) => void>()
  let queue: Promise<unknown> = Promise.resolve()

  function table<T extends TableName>(name: T): Map<string, Row<T>> {
    return (tables[name] ??= new Map()) as Map<string, Row<T>>
  }

  const committed = {
    async get<T extends TableName>(name: T, id: string) {
      const row = table(name).get(id)
      return row === undefined ? undefined : clone(row)
    },
    async all<T extends TableName>(name: T) {
      return [...table(name).values()].map((row) => clone(row))
    },
    async where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
      return matching(await committed.all(name), field, value)
    },
  }

  async function run<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    { dryRun = false, notify = true }: TransactionOptions & { notify?: boolean },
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
        const merged = new Map<string, unknown>(table(name))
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
        written.push(clone(valid.version === event.version ? valid : event))
      },
    }

    const result = await fn(tx)
    if (!dryRun) {
      for (const [name, rows] of overlay) {
        const target = table(name) as Map<string, unknown>
        for (const [id, row] of rows) {
          if (row === DELETED) target.delete(id)
          else target.set(id, row)
        }
      }
      for (const item of written) log.push(item)
      for (const item of enqueued) outbox.push(item)
      if (notify && appended.length > 0) {
        const change: StoreChange = { events: [...appended], tables: changed }
        for (const listener of listeners) listener(change)
      }
    }
    return { result, events: [...appended] }
  }

  return {
    ...committed,
    transaction(fn, transactionOptions = {}) {
      const next = queue.then(() => run(fn, transactionOptions))
      queue = next.catch(() => undefined)
      return next
    },
    rebuild(build, rebuildOptions = {}) {
      return serial(async () => {
        const contents = await build({
          events: log.map(clone),
          outbox: outbox.map(clone),
          meta: Object.fromEntries([...meta].map(([key, value]) => [key, clone(value)])),
        })
        const saved = {
          tables: { ...tables },
          log: [...log],
          outbox: [...outbox],
          meta: new Map(meta),
        }
        for (const name of Object.keys(tables) as TableName[]) delete tables[name]
        log.length = 0
        try {
          const source = rebuildOptions.projected
          const sourceEvents = source ? await source.events() : []
          const sameLog =
            source !== undefined &&
            sourceEvents.length === contents.events.length &&
            sourceEvents.every((event, i) => event.id === contents.events[i]!.id)
          if (sameLog) {
            // The source already projected exactly these events: take its tables over.
            for (const name of tableNames) {
              const rows = await source.all(name)
              if (rows.length > 0) tables[name] = new Map(rows.map((row) => [row.id, row])) as never
            }
            for (const item of sourceEvents.map(clone)) log.push(item)
          } else {
            await run(
              async (tx) => {
                for (const event of contents.events) await tx.append(event)
              },
              { notify: false },
            )
          }
        } catch (error) {
          for (const name of Object.keys(tables) as TableName[]) delete tables[name]
          Object.assign(tables, saved.tables)
          log.length = 0
          for (const item of saved.log) log.push(item)
          throw error
        }
        outbox.length = 0
        for (const item of contents.outbox.map(clone)) outbox.push(item)
        meta.clear()
        for (const [key, value] of Object.entries(contents.meta)) meta.set(key, clone(value))
        if (rebuildOptions.backup) saveBackup(rebuildOptions.backup, saved)
        const change: StoreChange = {
          events: [],
          tables: new Set(Object.keys(tables) as TableName[]),
          reset: true,
        }
        for (const listener of listeners) listener(change)
      })
    },
    acceptPushed(accepted, { runIds, meta: metaPatch = {} }) {
      return serial(() => {
        const byId = new Map(accepted.map((event) => [event.id, event]))
        for (let i = 0; i < log.length; i++) {
          const pushed = byId.get(log[i]!.id)
          if (pushed) log[i] = clone(pushed)
        }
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
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
