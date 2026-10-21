import {
  isSynced,
  tableIndexes,
  tableNames,
  tableRanges,
  type IndexedField,
  type IndexedTable,
  type RangeIndex,
  type RangeOptions,
  type RangedTable,
  type ReadTables,
  type Row,
  type TableName,
} from '@keiko/core'
import type { SqlValue, SqliteDriver } from './driver.ts'

export const sqlTable = (table: TableName) => `t_${table}`

const indexFields = (table: TableName): readonly string[] =>
  (tableIndexes as Record<string, readonly string[]>)[table] ?? []

const rangesOf = (table: TableName): [string, { prefix?: string; field: string }][] =>
  Object.entries(
    (tableRanges as Record<string, Record<string, { prefix?: string; field: string }>>)[table] ??
      {},
  )

/** Orders in SQLite as JavaScript does, by UTF-16 code unit, where SQLite's own order is UTF-8 bytes. */
export function sortKey(value: string): string {
  let key = ''
  for (let i = 0; i < value.length; i++) key += value.charCodeAt(i).toString(16).padStart(4, '0')
  return key
}

const rangeKey = (value: unknown): SqlValue =>
  typeof value === 'number' ? value : typeof value === 'string' ? sortKey(value) : null

const indexKey = (value: unknown): SqlValue =>
  typeof value === 'string' || typeof value === 'number' ? value : null

/** Beside `id`, `sid` (its sort key) and `body` (its JSON). */
function columnsOf(table: TableName) {
  return [
    ...indexFields(table).map((field) => `i_${field}`),
    ...rangesOf(table).flatMap(([name, def]) => [
      ...(def.prefix ? [`p_${name}`] : []),
      `r_${name}`,
    ]),
  ]
}

// A synced row removed leaves a grave. `pending` lists this device's unpushed changes by table, id
// and HLC: marking them pushed deletes there, never rewriting a row with its content.
export function createRowTables(db: SqliteDriver) {
  for (const table of tableNames) {
    const name = sqlTable(table)
    const columns = columnsOf(table)
    const sync = isSynced(table) ? ', hlc TEXT NOT NULL' : ''
    db.exec(
      `CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, sid TEXT NOT NULL, body TEXT NOT NULL${sync}${columns
        .map((column) => `, ${column}`)
        .join('')}) WITHOUT ROWID`,
    )
    for (const field of indexFields(table)) {
      db.exec(`CREATE INDEX IF NOT EXISTS ${name}_i_${field} ON ${name} (i_${field})`)
    }
    for (const [range, def] of rangesOf(table)) {
      const key = def.prefix ? `p_${range}, r_${range}, sid` : `r_${range}, sid`
      db.exec(
        `CREATE INDEX IF NOT EXISTS ${name}_r_${range} ON ${name} (${key}) WHERE r_${range} IS NOT NULL`,
      )
    }
  }
  db.exec(
    'CREATE TABLE IF NOT EXISTS graves (tbl TEXT NOT NULL, id TEXT NOT NULL, hlc TEXT NOT NULL, PRIMARY KEY (tbl, id)) WITHOUT ROWID',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS pending (tbl TEXT NOT NULL, id TEXT NOT NULL, hlc TEXT NOT NULL, PRIMARY KEY (tbl, id)) WITHOUT ROWID',
  )
}

// Stays: a device not opened since layout 2 holds the only copy of what it hasn't pushed.
export function upgradeFromLayout2(db: SqliteDriver) {
  db.exec('BEGIN IMMEDIATE')
  try {
    createRowTables(db)
    for (const table of tableNames) {
      if (!isSynced(table)) continue
      const name = sqlTable(table)
      db.prepare(
        `INSERT OR REPLACE INTO pending (tbl, id, hlc) SELECT ?, id, hlc FROM ${name} WHERE pending = 1`,
      ).run(table)
      db.exec(`DROP INDEX IF EXISTS ${name}_pending`)
      db.exec(`ALTER TABLE ${name} DROP COLUMN pending`)
    }
    db.exec(
      'INSERT OR REPLACE INTO pending (tbl, id, hlc) SELECT tbl, id, hlc FROM graves WHERE pending = 1',
    )
    db.exec('DROP INDEX IF EXISTS graves_pending')
    db.exec('ALTER TABLE graves DROP COLUMN pending')
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/** A row's kept values, in the order of `columnsOf`. */
function valuesOf(table: TableName, row: { id: string }): SqlValue[] {
  const record = row as Record<string, unknown>
  const values: SqlValue[] = []
  for (const field of indexFields(table)) values.push(indexKey(record[field]))
  for (const [, def] of rangesOf(table)) {
    const value = rangeKey(record[def.field])
    if (def.prefix) values.push(value === null ? null : indexKey(record[def.prefix]))
    values.push(value)
  }
  return values
}

/** Ids per `IN (…)` lookup: well under SQLite's limit on parameters. */
const LOOKUP_CHUNK = 500

/** `keep`: a derived change, leaving the sync columns as they are. */
export type SyncColumns = { hlc: string; pending: boolean } | 'keep'

// Read in windows, never kept decoded: kept whole, the history would take most of the memory.
const unkept: ReadonlySet<TableName> = new Set<TableName>([
  'reviews',
  'scheduleChanges',
  'interactions',
  'media',
])

/** Past this many writes to a table in one transaction (a bulk write), its kept rows are let go. */
const KEPT_WRITES = 1000

/** Kept rows are shared by every reader. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) frozen(inner)
    Object.freeze(value)
  }
  return value
}

function placeOf(rows: readonly { id: string }[], id: string): number {
  let low = 0
  let high = rows.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (rows[mid]!.id < id) low = mid + 1
    else high = mid
  }
  return low
}

const decode = <T>(row: Record<string, SqlValue>) => JSON.parse(row['body'] as string) as T

interface Kept {
  byId: Map<string, { id: string }>
  whole: { id: string }[] | null
}

/**
 * Rows read are kept decoded: decoding was most of a query's time. Every write goes through here
 * and keeps them as SQLite has them, inside a transaction too; one that rolls back lets go of the
 * tables it wrote.
 */
export function rowTables(db: SqliteDriver) {
  const sql = (text: string) => db.prepare(text)

  const kept = new Map<TableName, Kept>()
  let journal: Map<TableName, number> | null = null

  const keptOf = (table: TableName) => {
    if (unkept.has(table)) return undefined
    let entry = kept.get(table)
    if (!entry) kept.set(table, (entry = { byId: new Map(), whole: null }))
    return entry
  }
  function keep<T extends { id: string }>(entry: Kept, row: T): T {
    frozen(row)
    entry.byId.set(row.id, row)
    if (entry.whole) {
      const at = placeOf(entry.whole, row.id)
      if (entry.whole[at]?.id === row.id) entry.whole[at] = row
      else entry.whole.splice(at, 0, row)
    }
    return row
  }
  function forget(entry: Kept, id: string) {
    entry.byId.delete(id)
    if (entry.whole) {
      const at = placeOf(entry.whole, id)
      if (entry.whole[at]?.id === id) entry.whole.splice(at, 1)
    }
  }
  function written(table: TableName, count: number): Kept | undefined {
    if (unkept.has(table)) return undefined
    if (journal) {
      const total = (journal.get(table) ?? 0) + count
      journal.set(table, total)
      if (total > KEPT_WRITES) {
        kept.delete(table)
        return undefined
      }
    }
    return kept.get(table)
  }

  function get<T extends TableName>(table: T, id: string): Row<T> | undefined {
    const entry = keptOf(table)
    const known = entry?.byId.get(id)
    if (known || entry?.whole) return known as Row<T> | undefined
    const row = sql(`SELECT body FROM ${sqlTable(table)} WHERE id = ?`).get(id)
    if (!row) return undefined
    const value = decode<Row<T>>(row)
    return entry ? keep(entry, value) : value
  }

  function getMany<T extends TableName>(table: T, ids: readonly string[]) {
    const entry = keptOf(table)
    const found = new Map<string, Row<T>>()
    const unread: string[] = []
    for (const id of new Set(ids)) {
      const known = entry?.byId.get(id)
      if (known) found.set(id, known as Row<T>)
      else if (!entry?.whole) unread.push(id)
    }
    for (let i = 0; i < unread.length; i += LOOKUP_CHUNK) {
      const chunk = unread.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      const rows = sql(`SELECT body FROM ${sqlTable(table)} WHERE id IN (${marks})`).all(...chunk)
      for (const row of rows) {
        const value = decode<Row<T>>(row)
        found.set(value.id, entry ? keep(entry, value) : value)
      }
    }
    return ids.map((id) => found.get(id))
  }

  function all<T extends TableName>(table: T): Row<T>[] {
    const entry = keptOf(table)
    if (!entry)
      return sql(`SELECT body FROM ${sqlTable(table)}`)
        .all()
        .map(decode<Row<T>>)
    if (!entry.whole) {
      const whole = sql(`SELECT body FROM ${sqlTable(table)} ORDER BY sid`)
        .all()
        .map((row) => frozen(decode<Row<T>>(row)))
      entry.byId = new Map(whole.map((row) => [row.id, row]))
      entry.whole = whole
    }
    return entry.whole.slice() as Row<T>[]
  }

  // A kept table reads ids from its index (no body), then only the rows not kept.
  function matching<T extends TableName>(table: T, query: string, params: SqlValue[]): Row<T>[] {
    if (unkept.has(table)) {
      return sql(`SELECT body ${query}`)
        .all(...params)
        .map(decode<Row<T>>)
    }
    const ids = sql(`SELECT id ${query}`)
      .all(...params)
      .map((row) => row['id'] as string)
    return getMany(table, ids) as Row<T>[]
  }

  function where<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Row<T>[] {
    if (!indexFields(table).includes(field)) throw new Error(`${field} isn't indexed`)
    return matching(table, `FROM ${sqlTable(table)} WHERE i_${field} IS ?`, [value])
  }

  function whereMany<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    values: readonly (string | null)[],
  ): Row<T>[][] {
    if (!indexFields(table).includes(field)) throw new Error(`${field} isn't indexed`)
    const byValue = new Map<string | null, Row<T>[]>(values.map((value) => [value, []]))
    const keys = [...new Set(values.filter((value) => value !== null))]
    for (let i = 0; i < keys.length; i += LOOKUP_CHUNK) {
      const chunk = keys.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      const rows = matching(table, `FROM ${sqlTable(table)} WHERE i_${field} IN (${marks})`, chunk)
      for (const row of rows) {
        byValue.get((row as Record<string, unknown>)[field] as string)!.push(row)
      }
    }
    if (byValue.has(null)) byValue.set(null, where(table, field, null))
    return values.map((value) => [...byValue.get(value)!])
  }

  function range<T extends RangedTable>(
    table: T,
    index: RangeIndex<T>,
    options: RangeOptions,
  ): Row<T>[] {
    const def = rangesOf(table).find(([name]) => name === index)?.[1]
    if (!def) throw new Error(`No range ${index} on ${table}`)
    if (options.limit === 0) return []
    const r = `r_${index}`
    const clauses = [`${r} IS NOT NULL`]
    const params: SqlValue[] = []
    if (def.prefix) {
      clauses.push(`p_${index} IS ?`)
      params.push(options.prefix ?? null)
    }
    if (options.from !== undefined) {
      clauses.push(`${r} >= ?`)
      params.push(rangeKey(options.from))
    }
    if (options.to !== undefined) {
      clauses.push(`${r} < ?`)
      params.push(rangeKey(options.to))
    }
    if (options.after) {
      const value = rangeKey(options.after.value)
      clauses.push(`(${r} > ? OR (${r} = ? AND sid > ?))`)
      params.push(value, value, sortKey(options.after.id))
    }
    const limit = options.limit === undefined ? '' : ` LIMIT ${Math.floor(options.limit)}`
    return matching(
      table,
      `FROM ${sqlTable(table)} WHERE ${clauses.join(' AND ')} ORDER BY ${r}, sid${limit}`,
      params,
    )
  }

  // `keep`: a derived change to rows that are there; one that isn't is left alone.
  function putMany(table: TableName, rows: readonly { id: string }[], sync?: SyncColumns) {
    const synced = isSynced(table)
    if (synced && !sync) throw new Error(`A write to ${table} needs its sync columns`)
    const columnsKept = columnsOf(table)
    const entry = written(table, rows.length)
    // What's kept is a copy decoded from what's stored: the writer may change its object later.
    const bodies = rows.map((row) => JSON.stringify(row))
    if (sync === 'keep') {
      const sets = ['sid = ?', 'body = ?', ...columnsKept.map((column) => `${column} = ?`)].join(
        ', ',
      )
      const statement = sql(`UPDATE ${sqlTable(table)} SET ${sets} WHERE id = ?`)
      rows.forEach((row, i) => {
        statement.run(sortKey(row.id), bodies[i]!, ...valuesOf(table, row), row.id)
        // Only a row that's there changes: one not kept stays unknown, one absent from a table
        // kept whole stays absent.
        if (entry?.byId.has(row.id)) keep(entry, JSON.parse(bodies[i]!) as { id: string })
      })
      return
    }
    const columns = ['id', 'sid', 'body', ...(synced ? ['hlc'] : []), ...columnsKept]
    const tuple = `(${columns.map(() => '?').join(', ')})`
    const per = Math.max(1, Math.floor(LOOKUP_CHUNK / columns.length))
    const syncValues: SqlValue[] = sync ? [sync.hlc] : []
    for (let i = 0; i < rows.length; i += per) {
      const chunk = rows.slice(i, i + per)
      sql(
        `INSERT OR REPLACE INTO ${sqlTable(table)} (${columns.join(', ')}) VALUES ${chunk
          .map(() => tuple)
          .join(', ')}`,
      ).run(
        ...chunk.flatMap((row, j) => [
          row.id,
          sortKey(row.id),
          bodies[i + j]!,
          ...syncValues,
          ...valuesOf(table, row),
        ]),
      )
    }
    if (sync) {
      markPending(
        table,
        rows.map((row) => row.id),
        sync.pending ? sync.hlc : null,
      )
    }
    if (entry) for (const body of bodies) keep(entry, JSON.parse(body) as { id: string })
  }

  /** With null: not this device's to push (what came from the server). */
  function markPending(table: TableName, ids: readonly string[], hlc: string | null) {
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK)
      if (hlc === null) {
        sql(`DELETE FROM pending WHERE tbl = ? AND id IN (${chunk.map(() => '?').join(', ')})`).run(
          table,
          ...chunk,
        )
      } else {
        sql(
          `INSERT OR REPLACE INTO pending (tbl, id, hlc) VALUES ${chunk.map(() => '(?, ?, ?)').join(', ')}`,
        ).run(...chunk.flatMap((id) => [table, id, hlc]))
      }
    }
  }

  function remove(table: TableName, id: string) {
    sql(`DELETE FROM ${sqlTable(table)} WHERE id = ?`).run(id)
    const entry = written(table, 1)
    if (entry) forget(entry, id)
  }

  function idsWhere(table: TableName, field: string, values: readonly string[]): string[] {
    if (field !== 'id' && !indexFields(table).includes(field)) {
      throw new Error(`${field} isn't indexed`)
    }
    const column = field === 'id' ? 'id' : `i_${field}`
    const ids: string[] = []
    const keys = [...new Set(values)]
    for (let i = 0; i < keys.length; i += LOOKUP_CHUNK) {
      const chunk = keys.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      for (const row of sql(`SELECT id FROM ${sqlTable(table)} WHERE ${column} IN (${marks})`).all(
        ...chunk,
      )) {
        ids.push(row['id'] as string)
      }
    }
    return ids
  }

  function removeMany(table: TableName, ids: readonly string[], grave?: { hlc: string }) {
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      if (grave) {
        sql(
          `INSERT OR REPLACE INTO graves (tbl, id, hlc) SELECT ?, id, ? FROM ${sqlTable(table)} WHERE id IN (${marks})`,
        ).run(table, grave.hlc, ...chunk)
        sql(
          `INSERT OR REPLACE INTO pending (tbl, id, hlc) SELECT ?, id, ? FROM ${sqlTable(table)} WHERE id IN (${marks})`,
        ).run(table, grave.hlc, ...chunk)
      }
      sql(`DELETE FROM ${sqlTable(table)} WHERE id IN (${marks})`).run(...chunk)
    }
    const entry = written(table, ids.length)
    if (entry) for (const id of ids) forget(entry, id)
  }

  function clear(table: TableName) {
    sql(`DELETE FROM ${sqlTable(table)}`).run()
    written(table, 0)
    kept.delete(table)
  }

  // A rollback lets go of each table it wrote: reads inside may have kept its writes.
  const transaction = {
    begin() {
      journal = new Map()
    },
    end(committed: boolean) {
      if (!committed) for (const table of journal?.keys() ?? []) kept.delete(table)
      journal = null
    },
  }

  const release = () => kept.clear()

  const view: ReadTables = {
    get: async (table, id) => get(table, id),
    getMany: async (table, ids) => getMany(table, ids),
    all: async (table) => all(table),
    where: async (table, field, value) => where(table, field, value),
    whereMany: async (table, field, values) => whereMany(table, field, values),
    range: async (table, index, options) => range(table, index, options),
  }

  return {
    get,
    getMany,
    putMany,
    remove,
    idsWhere,
    removeMany,
    clear,
    transaction,
    release,
    markPending,
    view,
  }
}

export type RowTables = ReturnType<typeof rowTables>
