export interface ByteSource {
  readonly size: number
  read(offset: number, length: number): Promise<Uint8Array>
}

export type SqlValue = string | number | bigint | null | Uint8Array
export type Row = Readonly<Record<string, SqlValue>>

/** Queries never sort or compare on name columns, whose `unicase` collation is Anki's own. */
export interface SqliteDatabase {
  all(sql: string, params?: readonly SqlValue[]): Promise<Row[]>
  close(): Promise<void>
}

/**
 * Anki's schema declares a `unicase` collation SQLite needs to read some tables: an opener registers
 * one, or rewrites its copy's schema to `NOCASE`.
 */
export type OpenSqlite = (bytes: Uint8Array) => Promise<SqliteDatabase>
