/** A value SQLite stores, as the drivers take and give it. */
export type SqlValue = string | number | null

/** A prepared statement: run many times with different parameters. */
export interface SqlStatement {
  run(...params: SqlValue[]): void
  get(...params: SqlValue[]): Record<string, SqlValue> | undefined
  all(...params: SqlValue[]): Record<string, SqlValue>[]
}

/**
 * A SQLite database, as each platform opens one (storage.md §6): `node:sqlite` on Node,
 * `@sqlite.org/sqlite-wasm` in a web worker, `expo-sqlite` on mobile. Every call answers
 * synchronously, so a store's transaction runs from BEGIN to COMMIT without yielding.
 */
export interface SqliteDriver {
  exec(sql: string): void
  prepare(sql: string): SqlStatement
  close(): void
}
