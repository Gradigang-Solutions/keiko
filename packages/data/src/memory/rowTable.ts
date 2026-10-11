import {
  inRange,
  tableIndexes,
  type RangeOptions,
  type RangeValue,
  type TableName,
} from '@keiko/core'

/** Orders rows by value, then id. */
export function compare(value: RangeValue, id: string, otherValue: RangeValue, otherId: string) {
  if (value !== otherValue) return value < otherValue ? -1 : 1
  return id < otherId ? -1 : id > otherId ? 1 : 0
}

/** Marks a row a layer removed, so the row below it doesn't show through. */
export const DELETED = Symbol('deleted')

type Entry = { id: string } | typeof DELETED

/**
 * One table in memory, indexed like a database's: for each field `tableIndexes` declares, a map
 * from value to the ids of rows holding it. Lookups cost what they return, never a scan.
 * Rows are never changed in place (writers store copies), so copying the table is cheap.
 */
export class RowTable {
  private readonly rows = new Map<string, Entry>()
  private readonly indexes = new Map<string, Map<unknown, Set<string>>>()

  constructor(name: TableName) {
    const fields: readonly string[] =
      (tableIndexes as Record<string, readonly string[]>)[name] ?? []
    for (const field of fields) this.indexes.set(field, new Map())
  }

  get size() {
    return this.rows.size
  }

  has(id: string) {
    return this.rows.has(id)
  }

  get(id: string): Entry | undefined {
    return this.rows.get(id)
  }

  set(id: string, entry: Entry) {
    this.unindex(id)
    this.rows.set(id, entry)
    if (entry === DELETED) return
    for (const [field, values] of this.indexes) {
      const value = (entry as Record<string, unknown>)[field]
      let ids = values.get(value)
      if (!ids) values.set(value, (ids = new Set()))
      ids.add(id)
    }
  }

  delete(id: string) {
    this.unindex(id)
    this.rows.delete(id)
  }

  keys() {
    return this.rows.keys()
  }

  entries() {
    return this.rows.entries()
  }

  /** Live rows (not `DELETED` markers). */
  *live(): Generator<{ id: string }> {
    for (const entry of this.rows.values()) if (entry !== DELETED) yield entry
  }

  /** Live rows whose indexed `field` equals `value`. */
  *lookup(field: string, value: unknown): Generator<{ id: string }> {
    const index = this.indexes.get(field)
    if (!index) throw new Error(`${field} isn't indexed`)
    for (const id of index.get(value) ?? []) yield this.rows.get(id) as { id: string }
  }

  /**
   * Live rows of an ordered index, sorted by its field then id (see `ReadTables.range`). A scan
   * here, without copying rows; a database walks its index instead.
   */
  ordered(index: { prefix?: string; field: string }, options: RangeOptions): { id: string }[] {
    const { prefix, from, to, after, limit } = options
    const rows: { id: string }[] = []
    for (const row of this.live()) {
      const record = row as Record<string, unknown>
      if (index.prefix !== undefined && record[index.prefix] !== prefix) continue
      if (!inRange(record[index.field], from, to)) continue
      if (after && compare(record[index.field] as RangeValue, row.id, after.value, after.id) <= 0) {
        continue
      }
      rows.push(row)
    }
    const value = (row: { id: string }) =>
      (row as Record<string, unknown>)[index.field] as RangeValue
    rows.sort((a, b) => compare(value(a), a.id, value(b), b.id))
    return limit === undefined ? rows : rows.slice(0, limit)
  }

  copy(name: TableName): RowTable {
    const copy = new RowTable(name)
    for (const [id, entry] of this.rows) copy.rows.set(id, entry)
    for (const [field, values] of this.indexes) {
      const target = copy.indexes.get(field)!
      for (const [value, ids] of values) target.set(value, new Set(ids))
    }
    return copy
  }

  private unindex(id: string) {
    const old = this.rows.get(id)
    if (old === undefined || old === DELETED) return
    for (const [field, values] of this.indexes) {
      values.get((old as Record<string, unknown>)[field])?.delete(id)
    }
  }
}
