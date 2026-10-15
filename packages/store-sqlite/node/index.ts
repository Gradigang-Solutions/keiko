import { DatabaseSync } from 'node:sqlite'
import { preparedOnce, type SqlValue, type SqliteDriver } from '../src/index.ts'

/**
 * A SQLite database on Node (`node:sqlite`): a file, or `:memory:`; `readOnly` for a reader beside
 * the file's writer. Its statements are prepared once per text.
 */
export function openNodeSqlite(path: string, options: { readOnly?: boolean } = {}): SqliteDriver {
  const db = new DatabaseSync(path, { readOnly: options.readOnly ?? false })
  // A store is the only writer of its file; WAL lets a backup or a reader in another process
  // see committed data meanwhile.
  if (path !== ':memory:' && !options.readOnly) db.exec('PRAGMA journal_mode = WAL')
  return {
    exec: (sql) => db.exec(sql),
    prepare: preparedOnce((sql) => {
      const statement = db.prepare(sql)
      return {
        run: (...params) => void statement.run(...params),
        get: (...params) => statement.get(...params) as Record<string, SqlValue> | undefined,
        all: (...params) => statement.all(...params) as Record<string, SqlValue>[],
      }
    }),
    close: () => db.close(),
    inTransaction: () => db.isTransaction,
  }
}
