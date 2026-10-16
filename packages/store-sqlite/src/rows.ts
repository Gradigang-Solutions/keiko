import {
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

/** Where rows live: the tables, or the base tables (the confirmed events' projection). */
export type Space = 'live' | 'base'

const prefixes: Record<Space, string> = { live: 'l', base: 'b' }
const sqlTable = (space: Space, table: TableName) => `${prefixes[space]}_${table}`

const indexFields = (table: TableName): readonly string[] =>
  (tableIndexes as Record<string, readonly string[]>)[table] ?? []

const rangesOf = (table: TableName): [string, { prefix?: string; field: string }][] =>
  Object.entries(
    (tableRanges as Record<string, Record<string, { prefix?: string; field: string }>>)[table] ??
      {},
  )

/**
 * A string as a key SQLite orders as JavaScript does: by UTF-16 code unit (the store contract's
 * rule), where SQLite's own order is UTF-8 bytes. Each unit as four hex digits.
 */
export function sortKey(value: string): string {
  let key = ''
  for (let i = 0; i < value.length; i++) key += value.charCodeAt(i).toString(16).padStart(4, '0')
  return key
}

/** A range field's value as stored: numbers as they are, strings by `sortKey`, others not at all. */
const rangeKey = (value: unknown): SqlValue =>
  typeof value === 'number' ? value : typeof value === 'string' ? sortKey(value) : null

/** An indexed field's value as stored for an equality lookup. */
const indexKey = (value: unknown): SqlValue =>
  typeof value === 'string' || typeof value === 'number' ? value : null

/** The columns of a row table, beside `id`, `sid` (its sort key) and `body` (the row as JSON). */
function columnsOf(table: TableName) {
  return [
    ...indexFields(table).map((field) => `i_${field}`),
    ...rangesOf(table).flatMap(([name, def]) => [
      ...(def.prefix ? [`p_${name}`] : []),
      `r_${name}`,
    ]),
  ]
}

/** Creates the row tables of both spaces, with their indexes (missing ones only). */
export function createRowTables(db: SqliteDriver) {
  for (const space of ['live', 'base'] as const) {
    for (const table of tableNames) {
      const name = sqlTable(space, table)
      const columns = columnsOf(table)
      db.exec(
        `CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, sid TEXT NOT NULL, body TEXT NOT NULL${columns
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
  }
}

/** Rows read back from their JSON. */
const parse = <T>(rows: readonly Record<string, SqlValue>[]) =>
  rows.map((row) => JSON.parse(row['body'] as string) as T)

/** A row's values, in the order of its table's columns. */
function valuesOf(table: TableName, row: { id: string }): SqlValue[] {
  const record = row as Record<string, unknown>
  const values: SqlValue[] = [row.id, sortKey(row.id), JSON.stringify(row)]
  for (const field of indexFields(table)) values.push(indexKey(record[field]))
  for (const [, def] of rangesOf(table)) {
    const value = rangeKey(record[def.field])
    if (def.prefix) values.push(value === null ? null : indexKey(record[def.prefix]))
    values.push(value)
  }
  return values
}

/** Empties a space's row tables (a library file's base tables). */
export function clearSpace(db: SqliteDriver, space: Space) {
  for (const table of tableNames) db.exec(`DELETE FROM ${sqlTable(space, table)}`)
}

/** Ids per `IN (…)` lookup: well under SQLite's limit on parameters. */
const LOOKUP_CHUNK = 500

/**
 * The row tables of a store, read and written synchronously (the driver is): what the store's
 * transactions, rebuilds and rebases write, and what its readers read.
 */
export function rowTables(db: SqliteDriver) {
  const sql = (text: string) => db.prepare(text)

  function get<T extends TableName>(space: Space, table: T, id: string): Row<T> | undefined {
    const row = sql(`SELECT body FROM ${sqlTable(space, table)} WHERE id = ?`).get(id)
    return row ? (JSON.parse(row['body'] as string) as Row<T>) : undefined
  }

  function getMany<T extends TableName>(space: Space, table: T, ids: readonly string[]) {
    const found = new Map<string, Row<T>>()
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      const rows = sql(`SELECT body FROM ${sqlTable(space, table)} WHERE id IN (${marks})`).all(
        ...chunk,
      )
      for (const row of parse<Row<T>>(rows)) found.set(row.id, row)
    }
    return ids.map((id) => found.get(id))
  }

  function all<T extends TableName>(space: Space, table: T): Row<T>[] {
    return parse<Row<T>>(sql(`SELECT body FROM ${sqlTable(space, table)}`).all())
  }

  function where<T extends IndexedTable>(
    space: Space,
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Row<T>[] {
    if (!indexFields(table).includes(field)) throw new Error(`${field} isn't indexed`)
    return parse<Row<T>>(
      sql(`SELECT body FROM ${sqlTable(space, table)} WHERE i_${field} IS ?`).all(value),
    )
  }

  function whereMany<T extends IndexedTable>(
    space: Space,
    table: T,
    field: IndexedField<T>,
    values: readonly (string | null)[],
  ): Row<T>[][] {
    if (!indexFields(table).includes(field)) throw new Error(`${field} isn't indexed`)
    const byValue = new Map<string | null, Row<T>[]>(values.map((value) => [value, []]))
    const keys = values.filter((value) => value !== null)
    for (let i = 0; i < keys.length; i += LOOKUP_CHUNK) {
      const chunk = keys.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      const rows = sql(
        `SELECT i_${field} AS k, body FROM ${sqlTable(space, table)} WHERE i_${field} IN (${marks})`,
      ).all(...chunk)
      for (const row of rows) {
        byValue.get(row['k'] as string)!.push(JSON.parse(row['body'] as string) as Row<T>)
      }
    }
    if (byValue.has(null)) byValue.set(null, where(space, table, field, null))
    return values.map((value) => [...byValue.get(value)!])
  }

  function range<T extends RangedTable>(
    space: Space,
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
    return parse<Row<T>>(
      sql(
        `SELECT body FROM ${sqlTable(space, table)} WHERE ${clauses.join(' AND ')} ORDER BY ${r}, sid${limit}`,
      ).all(...params),
    )
  }

  /** Writes rows, as many in one statement as stays well under SQLite's limit on parameters. */
  function putMany(space: Space, table: TableName, rows: readonly { id: string }[]) {
    const columns = ['id', 'sid', 'body', ...columnsOf(table)]
    const tuple = `(${columns.map(() => '?').join(', ')})`
    const per = Math.max(1, Math.floor(LOOKUP_CHUNK / columns.length))
    for (let i = 0; i < rows.length; i += per) {
      const chunk = rows.slice(i, i + per)
      sql(
        `INSERT OR REPLACE INTO ${sqlTable(space, table)} (${columns.join(', ')}) VALUES ${chunk
          .map(() => tuple)
          .join(', ')}`,
      ).run(...chunk.flatMap((row) => valuesOf(table, row)))
    }
  }

  function put(space: Space, table: TableName, row: { id: string }) {
    putMany(space, table, [row])
  }

  function remove(space: Space, table: TableName, id: string) {
    sql(`DELETE FROM ${sqlTable(space, table)} WHERE id = ?`).run(id)
  }

  function clear(space: Space, table: TableName) {
    sql(`DELETE FROM ${sqlTable(space, table)}`).run()
  }

  /** Makes `to`'s rows of `table` a copy of `from`'s. */
  function copy(from: Space, to: Space, table: TableName) {
    clear(to, table)
    sql(`INSERT INTO ${sqlTable(to, table)} SELECT * FROM ${sqlTable(from, table)}`).run()
  }

  /** A space as a store's readers see it. */
  function view(space: Space): ReadTables {
    return {
      get: async (table, id) => get(space, table, id),
      getMany: async (table, ids) => getMany(space, table, ids),
      all: async (table) => all(space, table),
      where: async (table, field, value) => where(space, table, field, value),
      whereMany: async (table, field, values) => whereMany(space, table, field, values),
      range: async (table, index, options) => range(space, table, index, options),
    }
  }

  return { get, put, putMany, remove, clear, copy, view }
}

export type RowTables = ReturnType<typeof rowTables>
