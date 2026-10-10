import {
  projections as defaultProjections,
  validateEvent,
  type KeikoEvent,
  type Projection,
  type Row,
  type Store,
  type StoreChange,
  type TableName,
  type Transaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'

type Tables = { [T in TableName]: Map<string, Row<T>> }
type Overlay = Map<TableName, Map<string, unknown>>

const DELETED = Symbol('deleted')

/** Rows and events are plain JSON by design, so a JSON round-trip is a full copy. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export interface MemoryStoreOptions {
  projections?: readonly Projection[]
}

/** The in-memory `Store`: backs `createTestApp()` and serves as the reference implementation. */
export function createMemoryStore(options: MemoryStoreOptions = {}): Store {
  const projections = options.projections ?? defaultProjections
  const tables = {} as Tables
  const log: KeikoEvent[] = []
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
  }

  async function run<R>(
    fn: (tx: Transaction) => Promise<R>,
    { dryRun = false, notify = true }: TransactionOptions & { notify?: boolean },
  ): Promise<TransactionResult<R>> {
    const overlay: Overlay = new Map()
    const appended: KeikoEvent[] = []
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
      async put<T extends TableName>(name: T, row: Row<T>) {
        pending(name).set(row.id, clone(row))
        changed.add(name)
      },
      async delete<T extends TableName>(name: T, id: string) {
        pending(name).set(id, DELETED)
        changed.add(name)
      },
    }

    const tx: Transaction = {
      get: writable.get,
      all: writable.all,
      appended,
      async append(event) {
        const valid = validateEvent(event)
        for (const projection of projections) {
          if (projection.handles.includes(valid.type)) await projection.apply(valid, writable)
        }
        appended.push(clone(valid))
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
      log.push(...appended)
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
    reset(events) {
      const next = queue.then(async () => {
        const savedTables = { ...tables }
        const savedLog = [...log]
        for (const name of Object.keys(tables) as TableName[]) delete tables[name]
        log.length = 0
        try {
          await run(
            async (tx) => {
              for (const event of events) await tx.append(event)
            },
            { notify: false },
          )
        } catch (error) {
          for (const name of Object.keys(tables) as TableName[]) delete tables[name]
          Object.assign(tables, savedTables)
          log.length = 0
          log.push(...savedLog)
          throw error
        }
        const change: StoreChange = {
          events: [],
          tables: new Set(Object.keys(tables) as TableName[]),
          reset: true,
        }
        for (const listener of listeners) listener(change)
      })
      queue = next.catch(() => undefined)
      return next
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
