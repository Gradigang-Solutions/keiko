import { createAi, type Ai, type AiStorage, type LoggedRequest, type ProviderId } from '@keiko/ai'
import type { SqliteDriver } from '@keiko/store-sqlite'

/**
 * The AI on this device for the open library: its provider keys and request log in a database of
 * the library's own, never synced and never sent to Keiko's server (architecture/ai.md §2).
 */
export function openDeviceAi(db: SqliteDriver): Ai {
  db.exec('CREATE TABLE IF NOT EXISTS keys (provider TEXT PRIMARY KEY, key TEXT NOT NULL)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL)',
  )
  db.exec('CREATE INDEX IF NOT EXISTS requests_at ON requests (at)')
  const storage: AiStorage = {
    async keys() {
      return Object.fromEntries(
        db
          .prepare('SELECT provider, key FROM keys')
          .all()
          .map((row) => [row['provider'] as ProviderId, row['key'] as string]),
      )
    },
    async setKey(provider, key) {
      if (key === null) db.prepare('DELETE FROM keys WHERE provider = ?').run(provider)
      else
        db.prepare('INSERT OR REPLACE INTO keys (provider, key) VALUES (?, ?)').run(provider, key)
    },
    async requests(since) {
      return db
        .prepare('SELECT body FROM requests WHERE at >= ? ORDER BY at DESC, rowid DESC')
        .all(since)
        .map((row) => JSON.parse(row['body'] as string) as LoggedRequest)
    },
    async addRequest(request) {
      db.prepare('INSERT OR REPLACE INTO requests (id, at, body) VALUES (?, ?, ?)').run(
        request.id,
        request.at,
        JSON.stringify(request),
      )
    },
    async dropRequests(before) {
      db.prepare('DELETE FROM requests WHERE at < ?').run(before)
    },
  }
  return createAi({ storage })
}
