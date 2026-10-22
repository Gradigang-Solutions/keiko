import type { Library } from '@/shared/lib/account/library'
import type { SqliteDriver } from '@keiko/store-sqlite'

const parse = (row: Record<string, unknown> | undefined) =>
  row ? (JSON.parse(row['body'] as string) as Library) : undefined

export function registryDb(db: SqliteDriver) {
  db.exec('CREATE TABLE IF NOT EXISTS system (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS libraries (id TEXT PRIMARY KEY, accountId TEXT, openedAt INTEGER NOT NULL, body TEXT NOT NULL)',
  )
  db.exec('CREATE INDEX IF NOT EXISTS libraries_account ON libraries (accountId)')
  db.exec('CREATE TABLE IF NOT EXISTS removing (id TEXT PRIMARY KEY)')
  const systemValue = (key: string) =>
    db.prepare('SELECT value FROM system WHERE key = ?').get(key)?.['value'] as string | undefined
  return {
    systemValue,
    setSystem: (key: string, value: string) =>
      db.prepare('INSERT OR REPLACE INTO system (key, value) VALUES (?, ?)').run(key, value),
    get: (libraryId: string) =>
      parse(db.prepare('SELECT body FROM libraries WHERE id = ?').get(libraryId)),
    forAccount: (accountId: string) =>
      parse(db.prepare('SELECT body FROM libraries WHERE accountId = ? LIMIT 1').get(accountId)),
    lastOpened: () =>
      parse(db.prepare('SELECT body FROM libraries ORDER BY openedAt DESC LIMIT 1').get()),
    list: () =>
      db
        .prepare('SELECT body FROM libraries ORDER BY openedAt DESC')
        .all()
        .map((row) => parse(row)!),
    put: (library: Library) =>
      db
        .prepare(
          'INSERT OR REPLACE INTO libraries (id, accountId, openedAt, body) VALUES (?, ?, ?, ?)',
        )
        .run(library.id, library.accountId, library.openedAt, JSON.stringify(library)),
    atomically: <T>(work: () => T): T => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    remove(libraryId: string) {
      db.prepare('DELETE FROM libraries WHERE id = ?').run(libraryId)
      db.prepare('INSERT OR IGNORE INTO removing (id) VALUES (?)').run(libraryId)
      if (systemValue('open') === libraryId)
        db.prepare("DELETE FROM system WHERE key = 'open'").run()
    },
    removing: () =>
      db
        .prepare('SELECT id FROM removing')
        .all()
        .map((row) => row['id'] as string),
    removed: (libraryId: string) =>
      void db.prepare('DELETE FROM removing WHERE id = ?').run(libraryId),
  }
}
