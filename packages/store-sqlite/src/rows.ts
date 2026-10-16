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

/** A table's SQL name. */
export const sqlTable = (table: TableName) => `t_${table}`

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

/** The columns kept from a row's fields, beside `id`, `sid` (its sort key) and `body` (its JSON). */
function columnsOf(table: TableName) {
  return [
    ...indexFields(table).map((field) => `i_${field}`),
    ...rangesOf(table).flatMap(([name, def]) => [
      ...(def.prefix ? [`p_${name}`] : []),
      `r_${name}`,
    ]),
  ]
}

/**
 * Creates the row tables with their indexes (missing ones only). A synced table's rows also carry
 * `hlc` (their last write's) and `pending` (1: this device's change, not pushed yet); a synced row
 * removed leaves a grave with its removal's HLC.
 */
export function createRowTables(db: SqliteDriver) {
  for (const table of tableNames) {
    const name = sqlTable(table)
    const columns = columnsOf(table)
    const sync = isSynced(table) ? ', hlc TEXT NOT NULL, pending INTEGER NOT NULL' : ''
    db.exec(
      `CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, sid TEXT NOT NULL, body TEXT NOT NULL${sync}${columns
        .map((column) => `, ${column}`)
        .join('')}) WITHOUT ROWID`,
    )
    if (sync)
      db.exec(`CREATE INDEX IF NOT EXISTS ${name}_pending ON ${name} (id) WHERE pending = 1`)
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
    'CREATE TABLE IF NOT EXISTS graves (tbl TEXT NOT NULL, id TEXT NOT NULL, hlc TEXT NOT NULL, pending INTEGER NOT NULL, PRIMARY KEY (tbl, id)) WITHOUT ROWID',
  )
  db.exec('CREATE INDEX IF NOT EXISTS graves_pending ON graves (tbl, id) WHERE pending = 1')
}

/** Rows read back from their JSON. */
const parse = <T>(rows: readonly Record<string, SqlValue>[]) =>
  rows.map((row) => JSON.parse(row['body'] as string) as T)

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

/** How a synced row's write treats its sync columns: set them, or keep them (a derived change). */
export type SyncColumns = { hlc: string; pending: boolean } | 'keep'

/**
 * The row tables of a store, read and written synchronously (the driver is): what the store's
 * transactions, merges and rebuilds write, and what its readers read.
 */
export function rowTables(db: SqliteDriver) {
  const sql = (text: string) => db.prepare(text)

  function get<T extends TableName>(table: T, id: string): Row<T> | undefined {
    const row = sql(`SELECT body FROM ${sqlTable(table)} WHERE id = ?`).get(id)
    return row ? (JSON.parse(row['body'] as string) as Row<T>) : undefined
  }

  function getMany<T extends TableName>(table: T, ids: readonly string[]) {
    const found = new Map<string, Row<T>>()
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      const rows = sql(`SELECT body FROM ${sqlTable(table)} WHERE id IN (${marks})`).all(...chunk)
      for (const row of parse<Row<T>>(rows)) found.set(row.id, row)
    }
    return ids.map((id) => found.get(id))
  }

  function all<T extends TableName>(table: T): Row<T>[] {
    return parse<Row<T>>(sql(`SELECT body FROM ${sqlTable(table)}`).all())
  }

  function where<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Row<T>[] {
    if (!indexFields(table).includes(field)) throw new Error(`${field} isn't indexed`)
    return parse<Row<T>>(
      sql(`SELECT body FROM ${sqlTable(table)} WHERE i_${field} IS ?`).all(value),
    )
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
      const rows = sql(
        `SELECT i_${field} AS k, body FROM ${sqlTable(table)} WHERE i_${field} IN (${marks})`,
      ).all(...chunk)
      for (const row of rows) {
        byValue.get(row['k'] as string)!.push(JSON.parse(row['body'] as string) as Row<T>)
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
    return parse<Row<T>>(
      sql(
        `SELECT body FROM ${sqlTable(table)} WHERE ${clauses.join(' AND ')} ORDER BY ${r}, sid${limit}`,
      ).all(...params),
    )
  }

  /**
   * Writes rows, as many in one statement as stays well under SQLite's limit on parameters. A
   * synced table's rows set their sync columns, or keep them (`keep`: a derived change to rows
   * that are there; one that isn't is left alone).
   */
  function putMany(table: TableName, rows: readonly { id: string }[], sync?: SyncColumns) {
    const synced = isSynced(table)
    if (synced && !sync) throw new Error(`A write to ${table} needs its sync columns`)
    const kept = columnsOf(table)
    if (sync === 'keep') {
      const sets = ['sid = ?', 'body = ?', ...kept.map((column) => `${column} = ?`)].join(', ')
      const statement = sql(`UPDATE ${sqlTable(table)} SET ${sets} WHERE id = ?`)
      for (const row of rows) {
        statement.run(sortKey(row.id), JSON.stringify(row), ...valuesOf(table, row), row.id)
      }
      return
    }
    const columns = ['id', 'sid', 'body', ...(synced ? ['hlc', 'pending'] : []), ...kept]
    const tuple = `(${columns.map(() => '?').join(', ')})`
    const per = Math.max(1, Math.floor(LOOKUP_CHUNK / columns.length))
    const syncValues: SqlValue[] = sync ? [sync.hlc, sync.pending ? 1 : 0] : []
    for (let i = 0; i < rows.length; i += per) {
      const chunk = rows.slice(i, i + per)
      sql(
        `INSERT OR REPLACE INTO ${sqlTable(table)} (${columns.join(', ')}) VALUES ${chunk
          .map(() => tuple)
          .join(', ')}`,
      ).run(
        ...chunk.flatMap((row) => [
          row.id,
          sortKey(row.id),
          JSON.stringify(row),
          ...syncValues,
          ...valuesOf(table, row),
        ]),
      )
    }
  }

  function remove(table: TableName, id: string) {
    sql(`DELETE FROM ${sqlTable(table)} WHERE id = ?`).run(id)
  }

  /** The ids of the rows whose `field` (`id`, or an indexed field) is one of `values`. */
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

  /**
   * Removes rows by id, in chunks; a synced table's leave graves with `grave`'s HLC, pending (one
   * statement per chunk, the rows' ids read in SQL).
   */
  function removeMany(table: TableName, ids: readonly string[], grave?: { hlc: string }) {
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK)
      const marks = chunk.map(() => '?').join(', ')
      if (grave) {
        sql(
          `INSERT OR REPLACE INTO graves (tbl, id, hlc, pending) SELECT ?, id, ?, 1 FROM ${sqlTable(table)} WHERE id IN (${marks})`,
        ).run(table, grave.hlc, ...chunk)
      }
      sql(`DELETE FROM ${sqlTable(table)} WHERE id IN (${marks})`).run(...chunk)
    }
  }

  function clear(table: TableName) {
    sql(`DELETE FROM ${sqlTable(table)}`).run()
  }

  /** The tables as a store's readers see them. */
  const view: ReadTables = {
    get: async (table, id) => get(table, id),
    getMany: async (table, ids) => getMany(table, ids),
    all: async (table) => all(table),
    where: async (table, field, value) => where(table, field, value),
    whereMany: async (table, field, values) => whereMany(table, field, values),
    range: async (table, index, options) => range(table, index, options),
  }

  return { get, getMany, putMany, remove, idsWhere, removeMany, clear, view }
}

export type RowTables = ReturnType<typeof rowTables>
