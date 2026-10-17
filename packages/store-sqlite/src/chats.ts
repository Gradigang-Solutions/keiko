import type { ChatLocalStorage, ChatOp, LocalChat, LocalChatMessage } from '@keiko/data'
import type { SqliteDriver } from './driver.ts'

/**
 * A device's chats in a SQLite database of its own (the library's AI database on the web): the
 * chats, the messages of those opened here, and the changes waiting for the server. Never in the
 * library, its file or its earlier versions (architecture/ai.md §7).
 */
export function openSqliteChats(db: SqliteDriver): ChatLocalStorage {
  db.exec('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  // `ord`: the order messages were added here, after the server's `pos` once it's known.
  db.exec(
    'CREATE TABLE IF NOT EXISTS chat_messages (chat_id TEXT NOT NULL, id TEXT NOT NULL, ord INTEGER NOT NULL, pos INTEGER, files TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (chat_id, id))',
  )
  db.exec('CREATE INDEX IF NOT EXISTS chat_messages_order ON chat_messages (chat_id, pos, ord)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS chat_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, op TEXT NOT NULL)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS chat_state (id INTEGER PRIMARY KEY CHECK (id = 1), cursor INTEGER NOT NULL)',
  )
  db.exec('INSERT OR IGNORE INTO chat_state (id, cursor) VALUES (1, 0)')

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

  return {
    async chats() {
      return db
        .prepare('SELECT body FROM chats')
        .all()
        .map((row) => JSON.parse(row['body'] as string) as LocalChat)
    },
    async chat(chatId) {
      const row = db.prepare('SELECT body FROM chats WHERE id = ?').get(chatId)
      return row ? (JSON.parse(row['body'] as string) as LocalChat) : null
    },
    async putChat(chat) {
      db.prepare('INSERT OR REPLACE INTO chats (id, body) VALUES (?, ?)').run(
        chat.id,
        JSON.stringify(chat),
      )
    },
    async dropChat(chatId) {
      transaction(() => {
        db.prepare('DELETE FROM chats WHERE id = ?').run(chatId)
        db.prepare('DELETE FROM chat_messages WHERE chat_id = ?').run(chatId)
        db.prepare('DELETE FROM chat_outbox WHERE chat_id = ?').run(chatId)
      })
    },
    async messages(chatId) {
      return db
        .prepare(
          'SELECT pos, body FROM chat_messages WHERE chat_id = ? ORDER BY pos IS NULL, pos, ord',
        )
        .all(chatId)
        .map((row) => ({
          ...(JSON.parse(row['body'] as string) as Omit<LocalChatMessage, 'pos'>),
          pos: row['pos'] === null ? null : Number(row['pos']),
        }))
    },
    async putMessages(chatId, messages) {
      transaction(() => {
        let ord = Number(
          db
            .prepare('SELECT COALESCE(MAX(ord), 0) AS ord FROM chat_messages WHERE chat_id = ?')
            .get(chatId)!['ord'],
        )
        for (const { pos, ...message } of messages) {
          const here = db
            .prepare('SELECT pos FROM chat_messages WHERE chat_id = ? AND id = ?')
            .get(chatId, message.id)
          if (here) {
            if (pos !== null)
              db.prepare('UPDATE chat_messages SET pos = ? WHERE chat_id = ? AND id = ?').run(
                pos,
                chatId,
                message.id,
              )
            continue
          }
          db.prepare(
            'INSERT INTO chat_messages (chat_id, id, ord, pos, files, body) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(
            chatId,
            message.id,
            ++ord,
            pos,
            JSON.stringify(message.files),
            JSON.stringify(message),
          )
        }
      })
    },
    async files() {
      const files = new Set<string>()
      for (const row of db.prepare("SELECT files FROM chat_messages WHERE files != '[]'").all()) {
        for (const id of JSON.parse(row['files'] as string) as string[]) files.add(id)
      }
      return [...files]
    },
    async outbox() {
      return db
        .prepare('SELECT seq, chat_id, op FROM chat_outbox ORDER BY seq')
        .all()
        .map((row) => ({
          seq: Number(row['seq']),
          chatId: row['chat_id'] as string,
          op: JSON.parse(row['op'] as string) as ChatOp,
        }))
    },
    async enqueue(chatId, op) {
      db.prepare('INSERT INTO chat_outbox (chat_id, op) VALUES (?, ?)').run(
        chatId,
        JSON.stringify(op),
      )
    },
    async dequeue(seq) {
      db.prepare('DELETE FROM chat_outbox WHERE seq = ?').run(seq)
    },
    async cursor() {
      return Number(db.prepare('SELECT cursor FROM chat_state WHERE id = 1').get()!['cursor'])
    },
    async setCursor(cursor) {
      db.prepare('UPDATE chat_state SET cursor = ? WHERE id = 1').run(cursor)
    },
  }
}
