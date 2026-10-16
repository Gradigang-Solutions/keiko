/** A value SQLite stores, as the drivers take and give it (bytes: a BLOB). */
export type SqlValue = string | number | null | Uint8Array

/** A prepared statement: run many times with different parameters. */
export interface SqlStatement {
  run(...params: SqlValue[]): void
  get(...params: SqlValue[]): Record<string, SqlValue> | undefined
  all(...params: SqlValue[]): Record<string, SqlValue>[]
}

/**
 * A SQLite database, as each platform opens one (storage.md §2): `node:sqlite` on Node,
 * `@sqlite.org/sqlite-wasm` in a web worker, `expo-sqlite` on mobile. Every call answers
 * synchronously, so a store's transaction runs from BEGIN to COMMIT without yielding.
 */
export interface SqliteDriver {
  exec(sql: string): void
  /** The statement for `sql`, prepared once: a driver keeps its statements (`preparedOnce`). */
  prepare(sql: string): SqlStatement
  close(): void
}

/** A driver's `prepare` that keeps each statement, prepared the first time its text is asked for. */
export function preparedOnce(
  prepare: (sql: string) => SqlStatement,
): (sql: string) => SqlStatement {
  const statements = new Map<string, SqlStatement>()
  return (sql) => {
    let statement = statements.get(sql)
    if (!statement) statements.set(sql, (statement = prepare(sql)))
    return statement
  }
}
