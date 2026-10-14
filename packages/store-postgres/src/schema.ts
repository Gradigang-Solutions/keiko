import { tableIndexes, tableNames, tableRanges, type TableName } from '@keiko/core'
import type { Pool, PoolClient } from 'pg'

/**
 * The schema, derived from core's table definitions (`tableIndexes`, `tableRanges`), so it can't
 * fall out of step with what devices index. Every projection table holds each user's rows as JSON
 * (`row`), plus the columns its indexes read, written by the store with the row:
 *
 * - `e_<field>`: an equality field (`where`, a range's prefix), as JSON text, so `null` and a
 *   missing field stay apart as they do on devices.
 * - `r_<field>_n` / `r_<field>_s`: a range field, as a number, or as a string sort key.
 * - `id_key`: the id's sort key.
 *
 * Sort keys order strings as JavaScript does (by UTF-16 code unit): no collation does, so the
 * store writes them (`sortKey`).
 *
 * Rows carry a generation (`gen`): a rebuild writes the next one aside, and switching a table's
 * current generation (`keiko_generations`) swaps it in at once (data.md §7).
 */

const snake = (name: string) => name.replaceAll(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

export const tableOf = (name: TableName) => `t_${snake(name)}`
export const equalityColumn = (field: string) => `e_${snake(field)}`
export const rangeColumns = (field: string) => ({
  number: `r_${snake(field)}_n`,
  string: `r_${snake(field)}_s`,
})

type RangeDef = { prefix?: string; field: string }

/** Equality fields of a table: those it indexes, and its ranges' prefixes. */
export function equalityFields(name: TableName): string[] {
  const indexed: readonly string[] = (tableIndexes as Record<string, readonly string[]>)[name] ?? []
  const prefixes = Object.values(rangesOf(name)).flatMap((def) => def.prefix ?? [])
  return [...new Set([...indexed, ...prefixes])]
}

export function rangesOf(name: TableName): Record<string, RangeDef> {
  return (tableRanges as Record<string, Record<string, RangeDef>>)[name] ?? {}
}

export function rangeFields(name: TableName): string[] {
  return [...new Set(Object.values(rangesOf(name)).map((def) => def.field))]
}

/** JavaScript's string order (UTF-16 code units) as byte order: four hex digits per unit. */
export function sortKey(value: string): string {
  let key = ''
  for (let i = 0; i < value.length; i++) key += value.charCodeAt(i).toString(16).padStart(4, '0')
  return key
}

/** The indexed columns of a row, by column. */
export function indexedColumns(name: TableName, row: Record<string, unknown>) {
  const columns: Record<string, string | number | null> = { id_key: sortKey(String(row['id'])) }
  for (const field of equalityFields(name)) {
    const value = row[field]
    columns[equalityColumn(field)] = value === undefined ? null : JSON.stringify(value)
  }
  for (const field of rangeFields(name)) {
    const value = row[field]
    const { number, string } = rangeColumns(field)
    columns[number] = typeof value === 'number' ? value : null
    columns[string] = typeof value === 'string' ? sortKey(value) : null
  }
  return columns
}

function statements(): string[] {
  const sql = [
    `CREATE TABLE IF NOT EXISTS keiko_events (
      position bigserial PRIMARY KEY,
      user_id text NOT NULL,
      id text NOT NULL,
      hlc text COLLATE "C" NOT NULL,
      event jsonb NOT NULL,
      UNIQUE (user_id, id)
    )`,
    `CREATE INDEX IF NOT EXISTS i_keiko_events_user ON keiko_events (user_id, position)`,
    // The sync stream (server.md §6): an event's `seq`, the stream's epoch and head, the runs
    // pushed with the events, a force push's parts, and replaced epochs' events.
    `ALTER TABLE keiko_events ADD COLUMN IF NOT EXISTS seq bigint`,
    `CREATE INDEX IF NOT EXISTS i_keiko_events_seq ON keiko_events (user_id, seq)`,
    `CREATE TABLE IF NOT EXISTS keiko_streams (
      user_id text PRIMARY KEY,
      epoch text NOT NULL,
      head bigint NOT NULL
    )`,
    // The backup point the epoch was restored from (`StreamWrite.origin`).
    `ALTER TABLE keiko_streams ADD COLUMN IF NOT EXISTS origin jsonb`,
    `CREATE TABLE IF NOT EXISTS keiko_runs (
      user_id text NOT NULL,
      run_id text NOT NULL,
      run jsonb NOT NULL,
      PRIMARY KEY (user_id, run_id)
    )`,
    `CREATE TABLE IF NOT EXISTS keiko_upload_parts (
      user_id text NOT NULL,
      upload_id text NOT NULL,
      part integer NOT NULL,
      events jsonb NOT NULL,
      runs jsonb NOT NULL,
      PRIMARY KEY (user_id, part)
    )`,
    // Library backups (server.md §7.1): a point in a stream's history, an epoch and a head.
    `CREATE TABLE IF NOT EXISTS keiko_backups (
      user_id text NOT NULL,
      id text NOT NULL,
      kind text NOT NULL,
      epoch text NOT NULL,
      head bigint NOT NULL,
      created_at timestamptz NOT NULL,
      PRIMARY KEY (user_id, id)
    )`,
    // What replaced the history a `replaced` backup holds (a restore, a force push), for its label.
    `ALTER TABLE keiko_backups ADD COLUMN IF NOT EXISTS note jsonb`,
    `CREATE TABLE IF NOT EXISTS keiko_archived_events (
      user_id text NOT NULL,
      epoch text NOT NULL,
      seq bigint NOT NULL,
      event jsonb NOT NULL,
      archived_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, epoch, seq)
    )`,
    `CREATE TABLE IF NOT EXISTS keiko_generations (
      user_id text NOT NULL,
      table_name text NOT NULL,
      gen integer NOT NULL,
      PRIMARY KEY (user_id, table_name)
    )`,
    `CREATE TABLE IF NOT EXISTS keiko_projection_versions (
      user_id text NOT NULL,
      name text NOT NULL,
      version integer NOT NULL,
      PRIMARY KEY (user_id, name)
    )`,
  ]
  for (const name of tableNames) {
    const table = tableOf(name)
    sql.push(`CREATE TABLE IF NOT EXISTS ${table} (
      user_id text NOT NULL,
      gen integer NOT NULL,
      id text NOT NULL,
      id_key text COLLATE "C" NOT NULL,
      row jsonb NOT NULL,
      PRIMARY KEY (user_id, gen, id)
    )`)
    for (const field of equalityFields(name)) {
      const column = equalityColumn(field)
      sql.push(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} text COLLATE "C"`)
      sql.push(
        `CREATE INDEX IF NOT EXISTS i_${table}_${column} ON ${table} (user_id, gen, ${column})`,
      )
    }
    for (const field of rangeFields(name)) {
      const { number, string } = rangeColumns(field)
      sql.push(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${number} double precision`)
      sql.push(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${string} text COLLATE "C"`)
    }
    for (const [index, def] of Object.entries(rangesOf(name))) {
      const { number, string } = rangeColumns(def.field)
      const prefix = def.prefix ? `${equalityColumn(def.prefix)}, ` : ''
      sql.push(
        `CREATE INDEX IF NOT EXISTS i_${table}_${snake(index)} ON ${table} ` +
          `(user_id, gen, ${prefix}${number}, ${string}, id_key)`,
      )
    }
  }
  return sql
}

/**
 * Brings the database up to the current schema: tables, columns and indexes it lacks are added
 * (never dropped). Safe to run at every start; concurrent starts wait for each other.
 */
export async function migrate(pool: Pool): Promise<void> {
  const client: PoolClient = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['keiko:migrate'])
    for (const statement of statements()) await client.query(statement)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
