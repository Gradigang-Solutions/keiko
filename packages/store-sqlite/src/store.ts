import {
  checkRow,
  compareHlc,
  derive,
  DERIVED_VERSION,
  isDerived,
  isSynced,
  rebuildDerived,
  CancelledError,
  type RebuildProgress,
  reportError,
  sameJson,
  syncedTables,
  tableKinds,
  tableNames,
  type JsonValue,
  type Row,
  type RowChange,
  type Store,
  type StoreChange,
  type SyncRow,
  type SyncedTable,
  type TableName,
  type Transaction,
  type WritableTable,
  type WriteRun,
  type WriteTables,
} from '@keiko/core'
import type { SqlValue, SqliteDriver } from './driver.ts'
import { createRowTables, rowTables, sqlTable, upgradeFromLayout2 } from './rows.ts'

/** The SQLite store, and what only a database file can do. */
export interface SqliteStore extends Store {
  /**
   * Copies the database into a new file at `path` (`VACUUM INTO`), between transactions: what a
   * library file (`trimLibraryCopy`) or a backup is made from.
   */
  copyInto(path: string): Promise<void>
  /**
   * Lets go of the rows kept decoded in memory (the app in the background, storage.md §2): the
   * next reads take them from the database again.
   */
  release(): Promise<void>
}

export interface SqliteStoreOptions {
  /** Where a listener's error goes; by default it's logged (`reportError`), outside the commit. */
  onListenerError?: (error: unknown) => void
  /**
   * A read of the store while a transaction is open throws instead of waiting for it (tests): one
   * made from inside that transaction's callback would wait forever, the device frozen. A read
   * from outside is refused the same way (the two can't be told apart); a test that reads beside
   * a transaction on purpose turns this off.
   */
  strictReads?: boolean
}

/**
 * The layout of the database file; a file of layout 2 is converted as it opens, one of another
 * layout refused (`LayoutError`).
 */
export const LAYOUT = 3

/** The database file is of a layout this app doesn't read (a newer app's, or a far older one). */
export class LayoutError extends Error {
  override name = 'LayoutError'
  readonly layout: unknown
  constructor(layout: unknown) {
    super(`This library's database has layout ${String(layout)}; this app reads ${LAYOUT}`)
    this.layout = layout
  }
}

/** How often a long merge says how far it is, in rows (`merge`'s `progress`). */
const PROGRESS_ROWS = 1000

/** Rows read at a time when a method pages through a table. */
const PAGE = 500
/** What a row costs a request besides its JSON (its table, id, HLC and the punctuation). */
const ROW_OVERHEAD = 100

const json = <T>(value: SqlValue | undefined) => JSON.parse(value as string) as T
/** Rows are plain JSON: a round-trip is a copy nothing else holds. */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * SQLite's order for `id` (BINARY: the UTF-8 bytes, which is code point order), where JavaScript's
 * `<` compares UTF-16 code units: a page merged from two queries keeps the order they read in.
 */
function binaryOrder(a: string, b: string): number {
  for (let k = 0; k < Math.min(a.length, b.length); k++) {
    let x = a.charCodeAt(k)
    let y = b.charCodeAt(k)
    if (x === y) continue
    // Past U+D800, surrogates (code points from U+10000) go after U+E000–U+FFFF.
    if (x >= 0xd800 && y >= 0xd800) {
      x = x >= 0xe000 ? x - 0x800 : x + 0x2000
      y = y >= 0xe000 ? y - 0x800 : y + 0x2000
    }
    return x - y
  }
  return a.length - b.length
}

/** Changes that end where they began are no change. */
const real = (changes: Iterable<RowChange>) =>
  [...changes].filter((change) => !sameJson(change.before ?? null, change.after ?? null))

/** Checks rows from outside (the server, a library file): their table, shape, id and HLC. */
function checked(incoming: readonly SyncRow[]): SyncRow[] {
  return incoming.map((sync) => {
    const row = checkRow(sync.table, sync.row)
    if (row && row.id !== sync.id) throw new Error(`A ${sync.table} row came under another id`)
    return { ...sync, row }
  })
}

/**
 * The library's database (storage.md §2): the synced tables (each row with its last write's HLC,
 * and whether it's this device's change to push), the graves removed synced rows leave, this
 * device's tables, the derived tables, and the meta values. The driver is synchronous; a store
 * transaction is a SQLite transaction, one at a time, and reads from outside wait for it.
 */
export function openSqliteStore(db: SqliteDriver, options: SqliteStoreOptions = {}): SqliteStore {
  const onListenerError = options.onListenerError ?? reportError
  const listeners = new Set<(change: StoreChange) => void>()

  db.exec(`CREATE TABLE IF NOT EXISTS system (key TEXT PRIMARY KEY, body TEXT NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, body TEXT NOT NULL)`)
  const sql = (text: string) => db.prepare(text)

  function system<T>(key: string): T | undefined {
    const row = sql('SELECT body FROM system WHERE key = ?').get(key)
    return row ? json<T>(row['body']) : undefined
  }
  const setSystem = (key: string, value: unknown) =>
    sql('INSERT OR REPLACE INTO system (key, body) VALUES (?, ?)').run(key, JSON.stringify(value))

  const layout = system<number>('layout')
  // Kept past release (`upgradeFromLayout2`): a device not opened since layout 3 still has one.
  if (layout === 2) {
    upgradeFromLayout2(db)
    setSystem('layout', LAYOUT)
  } else if (layout !== undefined && layout !== LAYOUT) {
    throw new LayoutError(layout)
  }
  createRowTables(db)
  if (layout === undefined) {
    setSystem('layout', LAYOUT)
    setSystem('derivedVersion', DERIVED_VERSION)
  }
  const rows = rowTables(db)

  // Sync state: a synced row's HLC is on its row, or on its grave once removed.
  function hlcOf(table: SyncedTable, id: string): string | undefined {
    const row = sql(`SELECT hlc FROM ${sqlTable(table)} WHERE id = ?`).get(id)
    if (row) return row['hlc'] as string
    return sql('SELECT hlc FROM graves WHERE tbl = ? AND id = ?').get(table, id)?.['hlc'] as
      string | undefined
  }
  function bury(table: TableName, id: string, hlc: string, pending: boolean) {
    sql('INSERT OR REPLACE INTO graves (tbl, id, hlc) VALUES (?, ?, ?)').run(table, id, hlc)
    rows.markPending(table, [id], pending ? hlc : null)
  }
  const unbury = (table: TableName, id: string) =>
    sql('DELETE FROM graves WHERE tbl = ? AND id = ?').run(table, id)
  /** The highest HLC written: where a restarted device's clock carries on. */
  function noteHlc(hlc: string) {
    const last = system<string>('lastHlc')
    if (last === undefined || compareHlc(hlc, last) > 0) setSystem('lastHlc', hlc)
  }

  let queue: Promise<unknown> = Promise.resolve()
  /** Runs `op` after every queued transaction and write. */
  function serial<T>(op: () => Promise<T> | T): Promise<T> {
    const next = queue.then(op)
    queue = next.catch(() => undefined)
    return next
  }

  /**
   * The SQLite transaction open, settled when it ends: reads from outside it wait for it
   * (`outside`), as they'd otherwise see its uncommitted writes.
   */
  let open: Promise<unknown> | null = null
  function outside<A extends unknown[], R>(read: (...args: A) => R) {
    return async (...args: A): Promise<Awaited<R>> => {
      if (open && options.strictReads) {
        throw new Error(
          'The store was read while a transaction is open: from inside it, read through the transaction (this read would hang); a test reading beside it on purpose opens its store with strictReads off',
        )
      }
      // oxlint-disable-next-line no-unmodified-loop-condition -- the open transaction's end clears it
      while (open) await open
      return await read(...args)
    }
  }

  /** Runs `body` in one SQLite transaction, committed unless it throws (or `rollback`). */
  async function inTransaction<R>(body: () => Promise<R>, rollback = false): Promise<R> {
    db.exec('BEGIN IMMEDIATE')
    rows.transaction.begin()
    let committed = false
    let end!: () => void
    open = new Promise<void>((resolve) => (end = resolve))
    try {
      const result = await body()
      db.exec(rollback ? 'ROLLBACK' : 'COMMIT')
      committed = !rollback
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    } finally {
      rows.transaction.end(committed)
      open = null
      end()
    }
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
  const notifyReset = () => notify({ tables: new Set<TableName>(tableNames), reset: true })

  /**
   * What `derive` writes with: the derived tables, and derived fields of synced rows, whose sync
   * columns stay (a derived change is computed the same on every device, never pushed).
   */
  function derivedWrites(touched: Set<TableName>): WriteTables {
    const put = (table: TableName, many: readonly { id: string }[]) => {
      if (many.length === 0) return
      touched.add(table)
      rows.putMany(table, many, isSynced(table) ? 'keep' : undefined)
    }
    return {
      ...rows.view,
      put: async (table, row) => put(table, [row]),
      putMany: async (table, many) => put(table, many),
      async delete(table, id) {
        if (isSynced(table)) throw new Error(`derive can't remove a ${table} row`)
        touched.add(table)
        rows.remove(table, id)
      },
    }
  }

  async function runTransaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    { hlc, dryRun = false, run }: { hlc?: string; dryRun?: boolean; run?: WriteRun },
  ) {
    const changes = new Map<string, RowChange>()
    const touched = new Set<TableName>()
    // One for the whole transaction: `derive` keeps what it read for it (the scheduling inputs).
    const derived = derivedWrites(touched)
    /** Rows were removed in bulk (`removeAll`): the derived tables are computed again at the end. */
    let removedInBulk = false
    /** The change of a row, made on its first write with what it held before. */
    const changeOf = (table: TableName, id: string, before: () => Row<TableName> | null) => {
      const key = `${table}\0${id}`
      let change = changes.get(key)
      if (!change) {
        change = { table, id, before: before(), after: null, hlc: isSynced(table) ? hlc! : null }
        changes.set(key, change)
      }
      return change
    }
    const writable = (table: TableName) => {
      if (isDerived(table)) throw new Error(`${table} is derived: only derive writes it`)
      if (isSynced(table) && !hlc) throw new Error(`A write to ${table} needs the run's HLC`)
    }
    /**
     * Writes rows, then derives from what they changed at once: what the command reads next (a
     * card's schedule after a grade) is up to date.
     */
    async function write(table: WritableTable, many: readonly Row<WritableTable>[]) {
      writable(table)
      const current = rows.getMany(
        table,
        many.map((row) => row.id),
      )
      const written: RowChange[] = []
      many.forEach((row, i) => {
        const before = (current[i] ?? null) as Row<TableName> | null
        if (sameJson(before, row)) return
        changeOf(table, row.id, () => before).after = copy(row) as never
        written.push({ table, id: row.id, before, after: row, hlc: hlc ?? null })
      })
      if (written.length === 0) return
      const changed = written.map((change) => change.after as Row<WritableTable>)
      if (isSynced(table)) {
        rows.putMany(table, changed, { hlc: hlc!, pending: true })
        for (const row of changed) unbury(table, row.id)
      } else rows.putMany(table, changed)
      touched.add(table)
      await derive(written, derived, run)
    }
    const tx: Transaction = {
      ...rows.view,
      put: async (table, row) => write(table, [row]),
      putMany: async (table, many) => write(table, many),
      async patch(table, id, change) {
        const row = rows.get(table, id)
        if (!row) return undefined
        const next = { ...row, ...change }
        await write(table, [next])
        return next
      },
      async delete(table, id) {
        writable(table)
        const row = rows.get(table, id)
        if (!row) return
        changeOf(table, id, () => row as never).after = null
        rows.remove(table, id)
        if (isSynced(table)) bury(table, id, hlc!, true)
        touched.add(table)
        await derive([{ table, id, before: row, after: null, hlc: hlc ?? null }], derived, run)
      },
      async removeAll(table, field, values) {
        writable(table)
        const ids = rows.idsWhere(table, field, values)
        if (ids.length === 0) return 0
        // Written earlier in this transaction, then removed: gone, as a removal is.
        for (const id of ids) {
          const change = changes.get(`${table}\0${id}`)
          if (change) change.after = null
        }
        rows.removeMany(table, ids, isSynced(table) ? { hlc: hlc! } : undefined)
        if (isSynced(table)) noteHlc(hlc!)
        touched.add(table)
        removedInBulk = true
        return ids.length
      },
      // Copies: a change is updated in place as its row is written again, and a caller keeps
      // what it read (a proposal compares the rows before and after one of its changes).
      changes: () => real(changes.values()).map((change) => ({ ...change })),
    }
    const result = await inTransaction(async () => {
      const value = await fn(tx)
      // What `derive` would have done row by row, from the rows as they are now.
      if (removedInBulk) {
        if (run?.signal.aborted) throw new CancelledError()
        await recomputeDerived(touched, (progress) => void run?.progress(progress))
      }
      const made = real(changes.values())
      if (hlc && made.some((change) => isSynced(change.table))) noteHlc(hlc)
      return { result: value, changes: made }
    }, dryRun)
    if (!dryRun && removedInBulk) notifyReset()
    else if (!dryRun && touched.size > 0) notify({ tables: touched })
    return result
  }

  /** Every derived table emptied and computed again from the rows, inside the open transaction. */
  async function recomputeDerived(
    touched: Set<TableName>,
    onProgress?: (progress: RebuildProgress) => void,
  ) {
    for (const table of tableNames) if (isDerived(table)) rows.clear(table)
    await rebuildDerived(derivedWrites(touched), onProgress)
    setSystem('derivedVersion', DERIVED_VERSION)
  }

  /**
   * Writes synced rows as they came (`merge`: only those newer than what's here), then derives;
   * one transaction. Returns how many it wrote.
   */
  function apply(
    incoming: readonly SyncRow[],
    {
      onlyNewer,
      pending,
      run,
      derive: deriving = true,
      progress,
    }: {
      onlyNewer: boolean
      pending: boolean
      run?: WriteRun
      derive?: boolean
      progress?: (rows: number) => void
    },
  ) {
    const valid = checked(incoming)
    return serial(async () => {
      const touched = new Set<TableName>()
      const written = await inTransaction(async () => {
        const changes: RowChange[] = []
        let count = 0
        for (const { table, id, hlc, row } of valid) {
          if (onlyNewer) {
            const here = hlcOf(table, id)
            if (here !== undefined && compareHlc(here, hlc) >= 0) continue
          }
          // What it held before matters only to `derive`.
          const before = deriving ? (rows.get(table, id) ?? null) : null
          if (row) {
            rows.putMany(table, [row], { hlc, pending })
            unbury(table, id)
          } else {
            rows.remove(table, id)
            bury(table, id, hlc, pending)
          }
          if (deriving) changes.push({ table, id, before, after: row, hlc })
          if (++count % PROGRESS_ROWS === 0) progress?.(count)
          touched.add(table)
          noteHlc(hlc)
        }
        if (deriving) await derive(real(changes), derivedWrites(touched), run)
        return count
      })
      // Without `derive`, the derived tables are stale: subscribers hear once they're computed.
      if (deriving && touched.size > 0) notify({ tables: touched })
      return written
    })
  }

  /**
   * Synced rows of `table` (graves included), only the pending ones with `pendingOnly`, after
   * `after` by id, a page: each with its size as sent (its JSON and `ROW_OVERHEAD`). The pending
   * ones come from `pending`, a row's body joined (none: a grave). Every one: the table and its
   * graves read apart, each in its primary key's order, then merged (read as one union, every page
   * sorted all the rows left).
   */
  function syncPage(table: SyncedTable, pendingOnly: boolean, after: string, limit: number) {
    const page: { sync: SyncRow; size: number }[] = []
    const add = (id: string, hlc: string, body: string | null) =>
      page.push({
        sync: { table, id, hlc, row: body === null ? null : json(body) },
        size: ROW_OVERHEAD + (body?.length ?? 0),
      })
    if (pendingOnly) {
      for (const row of sql(
        `SELECT p.id AS id, p.hlc AS hlc, t.body AS body FROM pending p LEFT JOIN ${sqlTable(table)} t ON t.id = p.id WHERE p.tbl = ? AND p.id > ? ORDER BY p.id LIMIT ${limit}`,
      ).all(table, after)) {
        add(row['id'] as string, row['hlc'] as string, (row['body'] as string | null) ?? null)
      }
      return page
    }
    const here = sql(
      `SELECT id, hlc, body FROM ${sqlTable(table)} WHERE id > ? ORDER BY id LIMIT ${limit}`,
    ).all(after)
    const graves = sql(
      `SELECT id, hlc FROM graves WHERE tbl = ? AND id > ? ORDER BY id LIMIT ${limit}`,
    ).all(table, after)
    let i = 0
    let j = 0
    while (page.length < limit && (i < here.length || j < graves.length)) {
      const row = here[i]
      const grave = graves[j]
      if (row && (!grave || binaryOrder(row['id'] as string, grave['id'] as string) < 0)) {
        add(row['id'] as string, row['hlc'] as string, row['body'] as string)
        i++
      } else {
        add(grave!['id'] as string, grave!['hlc'] as string, null)
        j++
      }
    }
    return page
  }

  /**
   * Synced rows (only the pending ones with `pendingOnly`), in `syncedTables` order then by id,
   * from `start`, until about `maxBytes` (at least one, when there's any).
   */
  function collect(
    pendingOnly: boolean,
    maxBytes: number,
    start?: { table: SyncedTable; id: string },
  ) {
    const found: SyncRow[] = []
    let bytes = 0
    const first = start ? syncedTables.indexOf(start.table) : 0
    for (const table of syncedTables.slice(first)) {
      let after = start && table === start.table ? start.id : ''
      for (;;) {
        const page = syncPage(table, pendingOnly, after, PAGE)
        for (const { sync, size } of page) {
          if (found.length > 0 && bytes + size > maxBytes) return found
          found.push(sync)
          bytes += size
        }
        if (page.length < PAGE) break
        after = page.at(-1)!.sync.id
      }
    }
    return found
  }

  const store: SqliteStore = {
    get: outside(rows.view.get),
    getMany: outside(rows.view.getMany),
    all: outside(rows.view.all),
    where: outside(rows.view.where),
    whereMany: outside(rows.view.whereMany),
    range: outside(rows.view.range),
    transaction(fn, transactionOptions = {}) {
      return serial(() => runTransaction(fn, transactionOptions))
    },
    merge(incoming, mergeOptions = {}) {
      return apply(incoming, { onlyNewer: true, pending: false, ...mergeOptions })
    },
    async load(incoming, { pending }) {
      await apply(incoming, { onlyNewer: false, pending })
    },
    pending: ({ maxBytes, after }) => serial(() => collect(true, maxBytes, after)),
    pendingCount: () => serial(() => Number(sql('SELECT COUNT(*) AS n FROM pending').get()!['n'])),
    pushed(sent) {
      return serial(() =>
        inTransaction(async () => {
          // By table and HLC, many ids a statement: a run's rows share its HLC (a deck deleted for
          // good leaves 30,000 graves of one). Only those not written again since go.
          const groups = new Map<string, { table: SyncedTable; hlc: string; ids: string[] }>()
          for (const { table, id, hlc } of sent) {
            const key = `${table}\0${hlc}`
            let group = groups.get(key)
            if (!group) groups.set(key, (group = { table, hlc, ids: [] }))
            group.ids.push(id)
          }
          for (const { table, hlc, ids } of groups.values()) {
            for (let at = 0; at < ids.length; at += PAGE) {
              const chunk = ids.slice(at, at + PAGE)
              const marks = chunk.map(() => '?').join(', ')
              sql(`DELETE FROM pending WHERE tbl = ? AND hlc = ? AND id IN (${marks})`).run(
                table,
                hlc,
                ...chunk,
              )
            }
          }
        }),
      )
    },
    pushedUpTo(hlc) {
      return serial(() =>
        inTransaction(async () => {
          sql('DELETE FROM pending WHERE hlc <= ?').run(hlc)
        }),
      )
    },
    syncedRows: ({ after, maxBytes }) => serial(() => collect(false, maxBytes, after)),
    markUnpushed() {
      return serial(() =>
        inTransaction(async () => {
          // Every row as it is now; removals had nowhere to go yet.
          sql('DELETE FROM pending').run()
          for (const table of syncedTables) {
            sql(`INSERT INTO pending (tbl, id, hlc) SELECT ?, id, hlc FROM ${sqlTable(table)}`).run(
              table,
            )
          }
          sql('DELETE FROM graves').run()
        }),
      )
    },
    clearSynced() {
      return serial(async () => {
        await inTransaction(async () => {
          for (const table of tableNames) if (tableKinds[table] !== 'device') rows.clear(table)
          sql('DELETE FROM graves').run()
          sql('DELETE FROM pending').run()
        })
        notifyReset()
      })
    },
    lastHlc: () => serial(() => system<string>('lastHlc')),
    rebuildDerived({ onProgress } = {}) {
      return serial(async () => {
        const touched = new Set<TableName>()
        await inTransaction(async () => {
          await recomputeDerived(touched, onProgress)
        })
        notifyReset()
      })
    },
    derivedVersion: () => serial(() => system<number>('derivedVersion') ?? DERIVED_VERSION),
    markDerivedStale: () => serial(() => setSystem('derivedVersion', 0)),
    meta: (key: string) =>
      serial(() => {
        const row = sql('SELECT body FROM meta WHERE key = ?').get(key)
        return row ? json<JsonValue>(row['body']) : undefined
      }),
    setMeta(key, value) {
      return serial(() => {
        if (value === undefined) sql('DELETE FROM meta WHERE key = ?').run(key)
        else {
          sql('INSERT OR REPLACE INTO meta (key, body) VALUES (?, ?)').run(
            key,
            JSON.stringify(value),
          )
        }
      })
    },
    release: () => serial(() => rows.release()),
    copyInto(path) {
      return serial(() => {
        db.prepare('VACUUM INTO ?').run(path)
      })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return store
}
