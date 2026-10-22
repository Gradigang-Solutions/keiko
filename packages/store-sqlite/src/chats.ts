import type { Chat, ChatMessage, Chats } from '@keiko/core'
import type { SqliteDriver } from './driver.ts'

/** Chats live in a database of their own, never in the library or its file. */
export function openSqliteChats(db: SqliteDriver): Chats {
  // Chats synced with the account were kept by an older layout: dropped, not read.
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'chat_state'").get()) {
    for (const table of ['chats', 'chat_messages', 'chat_outbox', 'chat_state'])
      db.exec(`DROP TABLE IF EXISTS ${table}`)
  }
  db.exec('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS chat_messages (seq INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, id TEXT NOT NULL, files TEXT NOT NULL, body TEXT NOT NULL, UNIQUE (chat_id, id))',
  )

  const listeners = new Set<() => void>()
  const changed = () => {
    for (const listener of listeners) listener()
  }

  const transaction = (op: () => void) => {
    db.exec('BEGIN')
    try {
      op()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const get = (chatId: string) => {
    const row = db.prepare('SELECT body FROM chats WHERE id = ?').get(chatId)
    return row ? (JSON.parse(row['body'] as string) as Chat) : null
  }
  const put = (chat: Chat) =>
    db
      .prepare('INSERT OR REPLACE INTO chats (id, body) VALUES (?, ?)')
      .run(chat.id, JSON.stringify(chat))

  return {
    async list() {
      return db
        .prepare('SELECT body FROM chats')
        .all()
        .map((row) => JSON.parse(row['body'] as string) as Chat)
        .toSorted((a, b) => b.updatedAt - a.updatedAt)
    },
    chat: async (chatId) => get(chatId),
    async messages(chatId) {
      return db
        .prepare('SELECT body FROM chat_messages WHERE chat_id = ? ORDER BY seq')
        .all(chatId)
        .map((row) => JSON.parse(row['body'] as string) as ChatMessage)
    },
    async files() {
      const files = new Set<string>()
      for (const row of db.prepare("SELECT files FROM chat_messages WHERE files != '[]'").all()) {
        for (const id of JSON.parse(row['files'] as string) as string[]) files.add(id)
      }
      return [...files]
    },
    async create(chatId, at, fields = {}) {
      const here = get(chatId)
      if (here) return here
      const chat: Chat = {
        id: chatId,
        title: '',
        search: false,
        context: [],
        task: 'chat',
        listed: true,
        ...fields,
        createdAt: at,
        updatedAt: at,
      }
      put(chat)
      changed()
      return chat
    },
    async update(chatId, fields, at) {
      const chat = get(chatId)
      if (!chat) return
      put({ ...chat, ...fields, updatedAt: Math.max(chat.updatedAt, at) })
      changed()
    },
    async append(chatId, messages) {
      const chat = get(chatId)
      if (!chat || messages.length === 0) return
      transaction(() => {
        for (const message of messages) {
          db.prepare(
            'INSERT OR IGNORE INTO chat_messages (chat_id, id, files, body) VALUES (?, ?, ?, ?)',
          ).run(chatId, message.id, JSON.stringify(message.files), JSON.stringify(message))
        }
        const last = Math.max(...messages.map((message) => message.at))
        put({ ...chat, updatedAt: Math.max(chat.updatedAt, last) })
      })
      changed()
    },
    async remove(chatId) {
      transaction(() => {
        db.prepare('DELETE FROM chats WHERE id = ?').run(chatId)
        db.prepare('DELETE FROM chat_messages WHERE chat_id = ?').run(chatId)
      })
      changed()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
