import { DatabaseSync } from 'node:sqlite'
import type { SqlStatement, SqlValue, SqliteDriver } from '../src/index.ts'

/** A SQLite database on Node (`node:sqlite`): a file, or `:memory:`. */
export function openNodeSqlite(path: string): SqliteDriver {
  const db = new DatabaseSync(path)
  // A store is the only writer of its file; WAL lets a backup or a reader in another process
  // see committed data meanwhile.
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  return {
    exec: (sql) => db.exec(sql),
    prepare(sql): SqlStatement {
      const statement = db.prepare(sql)
      return {
        run: (...params) => void statement.run(...params),
        get: (...params) => statement.get(...params) as Record<string, SqlValue> | undefined,
        all: (...params) => statement.all(...params) as Record<string, SqlValue>[],
      }
    },
    close: () => db.close(),
  }
}
