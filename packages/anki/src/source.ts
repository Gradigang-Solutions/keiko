/**
 * What the reader needs from the platform. Each platform provides these: Node (`@keiko/anki/node`)
 * for tests, the server and MCP; SQLite in WebAssembly on the web; native SQLite on mobile.
 */

/** Random access to a package's bytes: a file, an uploaded blob. */
export interface ByteSource {
  readonly size: number
  read(offset: number, length: number): Promise<Uint8Array>
}

export type SqlValue = string | number | bigint | null | Uint8Array
export type Row = Readonly<Record<string, SqlValue>>

/**
 * A read-only SQLite database. Queries never sort or compare on name columns, whose `unicase`
 * collation is Anki's own.
 */
export interface SqliteDatabase {
  all(sql: string, params?: readonly SqlValue[]): Promise<Row[]>
  close(): Promise<void>
}

/**
 * Opens a collection (an SQLite file's bytes) read-only. Anki's schema declares a `unicase`
 * collation, which SQLite needs even to read some tables: an opener registers one, or rewrites
 * the schema of its own copy to `NOCASE` (the reader never relies on the difference).
 */
export type OpenSqlite = (bytes: Uint8Array) => Promise<SqliteDatabase>
