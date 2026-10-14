import { tableIndexes, tableNames, tableRanges, type Row, type TableName } from '@keiko/core'
import type { Dexie } from 'dexie'

/**
 * The database, derived from core's table definitions (`tableIndexes`, `tableRanges`), so it
 * can't fall out of step with what other backends index. Each projection table is an object store
 * of records holding the row (`row`) and the keys its indexes read, written with it:
 *
 * - `e_<field>`: an equality field (`where`, a range's prefix), as JSON text, so `null` (which
 *   IndexedDB can't index) is a value like any other, and a missing field isn't indexed.
 * - `r_<field>`: a range field as it is; a row where it's null isn't in the index.
 *
 * IndexedDB orders strings by UTF-16 code unit, as JavaScript does, so values and ids are keys
 * as they are. Every key starts with the row's slot: a table has two current slots, its rows and
 * its base rows (`DeviceStore.base`), and a rebuild writes new ones aside, then switches to them
 * in one transaction (data.md §7).
 *
 * Dexie adds tables and indexes added since a database was created (with a warning), so the
 * declared version stays 1 until a change needs an upgrade function. A new index starts empty,
 * though: the rows stored before it lack its keys. So the store records the layout its rows' keys
 * follow (`indexLayout`) and, when core's differs, rewrites every row's keys before use.
 */

/** What the keys of a stored row depend on: changes when core's indexes or ranges do. */
export const indexLayout = JSON.stringify({ tableIndexes, tableRanges })

export const objectStoreOf = (name: TableName) => `t_${name}`
export const equalityKey = (field: string) => `e_${field}`
export const rangeKey = (field: string) => `r_${field}`

type RangeDef = { prefix?: string; field: string }

export function rangesOf(name: TableName): Record<string, RangeDef> {
  return (tableRanges as Record<string, Record<string, RangeDef>>)[name] ?? {}
}

/** Equality fields of a table: those it indexes, and its ranges' prefixes. */
function equalityFields(name: TableName): string[] {
  const indexed: readonly string[] = (tableIndexes as Record<string, readonly string[]>)[name] ?? []
  const prefixes = Object.values(rangesOf(name)).flatMap((def) => def.prefix ?? [])
  return [...new Set([...indexed, ...prefixes])]
}

/** The index `where` reads for an equality field. */
export const equalityIndex = (field: string) => `[slot+${equalityKey(field)}+id]`

/** The index `range` reads for a range. */
export function rangeIndex(def: RangeDef): string {
  const prefix = def.prefix ? `${equalityKey(def.prefix)}+` : ''
  return `[slot+${prefix}${rangeKey(def.field)}+id]`
}

/** A projection row as stored. */
export interface RowRecord {
  slot: number
  id: string
  row: Row<TableName>
  [key: string]: unknown
}

/** A row as stored at `slot`, with the keys its indexes read. */
export function rowRecord(name: TableName, slot: number, row: Row<TableName>): RowRecord {
  const record: RowRecord = { slot, id: row.id, row }
  const fields = row as unknown as Record<string, unknown>
  for (const field of equalityFields(name)) {
    if (fields[field] !== undefined) record[equalityKey(field)] = JSON.stringify(fields[field])
  }
  for (const def of Object.values(rangesOf(name))) {
    const value = fields[def.field]
    if (typeof value === 'number' || typeof value === 'string') record[rangeKey(def.field)] = value
  }
  return record
}

/** An event of the log as stored; `pending` (1) while it has no `seq`, for the index. */
export interface EventRecord {
  position?: number
  id: string
  hlc: string
  pending?: 1
  event: unknown
}

export interface StageRecord {
  seq: number
  id: string
  event: unknown
}

export interface BackupRecord {
  n?: number
  id: string
  at: number
  outbox: unknown[]
}

/** A backup's event, by the backup's id and its place in it: a long log is saved by pages. */
export interface BackupEventRecord {
  backup: string
  position: number
  event: unknown
}

/** Each table's two current slots: its rows and its base rows. */
export type Slots = Record<string, { live: number; base: number }>

export function declareSchema(db: Dexie) {
  const stores: Record<string, string> = {
    events: '++position, &id, hlc, pending',
    outbox: '++position',
    meta: 'key',
    stage: 'seq, &id',
    backups: '++n, &id',
    backupEvents: '[backup+position]',
    // `versions` (projection versions) and `slots`.
    system: 'key',
  }
  for (const name of tableNames) {
    const indexed: readonly string[] =
      (tableIndexes as Record<string, readonly string[]>)[name] ?? []
    const indexes = [
      ...indexed.map(equalityIndex),
      ...Object.values(rangesOf(name)).map(rangeIndex),
    ]
    stores[objectStoreOf(name)] = ['[slot+id]', ...indexes].join(', ')
  }
  db.version(1).stores(stores)
}
