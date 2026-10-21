export type SqlValue = string | number | null | Uint8Array

export interface SqlStatement {
  run(...params: SqlValue[]): void
  get(...params: SqlValue[]): Record<string, SqlValue> | undefined
  all(...params: SqlValue[]): Record<string, SqlValue>[]
}

/** Every call is synchronous, so a store's transaction runs from BEGIN to COMMIT without yielding. */
export interface SqliteDriver {
  exec(sql: string): void
  prepare(sql: string): SqlStatement
  close(): void
}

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
