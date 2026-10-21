import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { backup as copyDatabase, DatabaseSync } from 'node:sqlite'
import { fileTables, filesOf, type SyncRow, type SyncedTable, type TableName } from '@keiko/core'
import type {
  ChatMessage,
  ChatStorage,
  ChatsRead,
  ChatsWrite,
  LibraryRead,
  LibraryWrite,
  StoredChat,
  StoredChatMessage,
  StoredSyncRow,
  SyncStorage,
} from '@keiko/data'
import type { SqliteDriver } from '../src/index.ts'
import { openNodeSqlite } from './index.ts'

export interface SqliteLibrariesOptions {
  /** Where the users' libraries are (`<dir>/libraries/<userId>.sqlite`). */
  dir: string
  /**
   * Each library in memory rather than in a file (tests): kept open while the process runs, and
   * read on its write connection, in turn with its writes.
   */
  memory?: boolean
  /** How many users' files stay open, the most recently used. Defaults to 64. */
  keepOpen?: number
  /**
   * Where `snapshot` copies the files for the host's backups: a deleted user's copy goes with
   * their file.
   */
  snapshotDir?: string
  /**
   * Whether an account still exists, asked before a deleted user's file is made again: their
   * account's deletion failed after the file went, and the account goes on, with an empty library.
   * Without it, a deleted user stays refused while the process runs.
   */
  userExists?: (userId: string) => Promise<boolean>
}

/**
 * A user's open library: its write connection, a read-only connection kept for the next read,
 * and its writes, which take turns.
 */
interface Library {
  path: string
  db: SqliteDriver
  queue: Promise<unknown>
  busy: number
  /** Called once nothing uses the file (`busy` back to 0). */
  idle: (() => void)[]
  reader: SqliteDriver | null
}

/** A request on the library ends. */
function release(library: Library) {
  library.busy--
  if (library.busy === 0) for (const done of library.idle.splice(0)) done()
}

/** Resolves once nothing uses the library. */
function idle(library: Library): Promise<void> {
  if (library.busy === 0) return Promise.resolve()
  return new Promise((resolve) => library.idle.push(resolve))
}

function closeLibrary(library: Library) {
  library.reader?.close()
  library.reader = null
  library.db.close()
}

/**
 * A library's tables: its generation and head, the newest version of each row with its `seq`, and
 * an upload's parts. Beside them, outside the library, the user's chats (architecture/ai.md §7):
 * each chat with its `seq`, and their messages in order. Backups were kept here once: their
 * tables go, with the space they took.
 */
function createTables(db: SqliteDriver) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS library (id INTEGER PRIMARY KEY CHECK (id = 1), generation TEXT NOT NULL, head INTEGER NOT NULL)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS rows (tbl TEXT NOT NULL, id TEXT NOT NULL, hlc TEXT NOT NULL, body TEXT, seq INTEGER NOT NULL, PRIMARY KEY (tbl, id)) WITHOUT ROWID',
  )
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS rows_seq ON rows (seq)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS upload_parts (upload_id TEXT NOT NULL, part INTEGER NOT NULL, rows TEXT NOT NULL, PRIMARY KEY (upload_id, part))',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, body TEXT NOT NULL)',
  )
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS chats_seq ON chats (seq)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS chat_messages (pos INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, files TEXT NOT NULL, body TEXT NOT NULL)',
  )
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_id ON chat_messages (chat_id, id)')
  db.exec('CREATE INDEX IF NOT EXISTS chat_messages_chat ON chat_messages (chat_id, pos)')
  db.exec('DROP TABLE IF EXISTS library_backups')
  db.exec('DROP TABLE IF EXISTS backup_rows')
  db.prepare('INSERT OR IGNORE INTO library (id, generation, head) VALUES (1, ?, 0)').run(
    randomUUID(),
  )
}

const parse = <T>(text: unknown) => JSON.parse(text as string) as T

/** The library's generation and head, as a connection to the user's file reads them. */
function libraryOf(db: SqliteDriver) {
  const row = db.prepare('SELECT generation, head FROM library WHERE id = 1').get()!
  return { generation: row['generation'] as string, head: Number(row['head']) }
}

const rowOf = (row: Record<string, unknown>): SyncRow => ({
  table: row['tbl'] as SyncedTable,
  id: row['id'] as string,
  hlc: row['hlc'] as string,
  row: row['body'] === null ? null : parse<SyncRow['row']>(row['body']),
})

const chatOf = (row: Record<string, unknown>): StoredChat => ({
  ...parse<Omit<StoredChat, 'seq'>>(row['body']),
  seq: Number(row['seq']),
})

/** A user's chats, as a connection to their file reads them. */
function chatsRead(db: SqliteDriver): ChatsRead {
  return {
    async list(after) {
      return db
        .prepare('SELECT seq, body FROM chats WHERE seq > ? ORDER BY seq')
        .all(after)
        .map(chatOf)
    },
    async head() {
      return Number(db.prepare('SELECT COALESCE(MAX(seq), 0) AS head FROM chats').get()!['head'])
    },
    async get(chatId) {
      const row = db.prepare('SELECT seq, body FROM chats WHERE id = ?').get(chatId)
      return row ? chatOf(row) : null
    },
    async messages(chatId, after, limit) {
      return db
        .prepare(
          `SELECT pos, id, at, files, body FROM chat_messages WHERE chat_id = ? AND pos > ? ORDER BY pos LIMIT ${Math.min(limit, 2 ** 31)}`,
        )
        .all(chatId, after)
        .map((row): StoredChatMessage => ({
          pos: Number(row['pos']),
          id: row['id'] as string,
          at: Number(row['at']),
          files: parse<string[]>(row['files']),
          body: parse<unknown>(row['body']),
        }))
    },
  }
}

function chatsWrite(db: SqliteDriver): ChatsWrite {
  const read = chatsRead(db)
  return {
    ...read,
    async put(chat) {
      const seq = (await read.head()) + 1
      db.prepare('INSERT OR REPLACE INTO chats (id, seq, body) VALUES (?, ?, ?)').run(
        chat.id,
        seq,
        JSON.stringify(chat),
      )
    },
    async append(chatId, messages: readonly ChatMessage[]) {
      let added = 0
      for (const message of messages) {
        const here = db
          .prepare('SELECT 1 FROM chat_messages WHERE chat_id = ? AND id = ?')
          .get(chatId, message.id)
        if (here) continue
        db.prepare(
          'INSERT INTO chat_messages (chat_id, id, at, files, body) VALUES (?, ?, ?, ?, ?)',
        ).run(
          chatId,
          message.id,
          message.at,
          JSON.stringify(message.files),
          JSON.stringify(message.body),
        )
        added++
      }
      return added
    },
    async clear(chatId) {
      db.prepare('DELETE FROM chat_messages WHERE chat_id = ?').run(chatId)
    },
  }
}

/**
 * Each user's library on the server as a SQLite file of its own (storage.md §3): the newest
 * version of each synced row, an upload's parts, the user's chats. One process serves them: a user's
 * writes take turns, each one SQLite transaction; reads open the file again, read-only, and see a
 * snapshot (WAL), never waiting on a write. The most recently used files stay open.
 */
export function createSqliteLibraries(options: SqliteLibrariesOptions) {
  const memory = options.memory ?? false
  const keepOpen = memory ? Number.POSITIVE_INFINITY : (options.keepOpen ?? 64)
  const librariesDir = join(options.dir, 'libraries')
  if (!memory) mkdirSync(librariesDir, { recursive: true })
  const opened = new Map<string, Promise<Library>>()
  /** Requests that asked for a user's file and haven't counted themselves in `busy` yet. */
  const asking = new Map<string, number>()
  /** Users being deleted: their file isn't opened (made) again meanwhile. */
  const deleting = new Set<string>()
  /** Users deleted while this process runs: refused while their account is gone. */
  const deleted = new Set<string>()

  /**
   * A user's file: their id, made safe for a file name (ids are UUIDs or Better Auth's). Another
   * character, an upper-case letter too (disks that ignore case), is `%` and four hex digits, so
   * two ids never share a name.
   */
  const pathOf = (userId: string) =>
    join(
      librariesDir,
      `${userId.replaceAll(/[^a-z0-9_-]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}.sqlite`,
    )

  /** Closes the least recently used files past `keepOpen`, leaving those in use. */
  async function trim() {
    for (const [userId, library] of opened) {
      if (opened.size <= keepOpen) return
      const open = await library
      if (open.busy > 0 || asking.has(userId) || opened.get(userId) !== library) continue
      opened.delete(userId)
      closeLibrary(open)
    }
  }

  /** A user's library, opened once and kept while in use. */
  function libraryFor(userId: string): Promise<Library> {
    const refused = () => new Error(`User ${userId} is deleted`)
    if (deleting.has(userId)) return Promise.reject(refused())
    if (deleted.has(userId)) {
      return (async () => {
        if (!(await options.userExists?.(userId))) throw refused()
        deleted.delete(userId)
        return libraryFor(userId)
      })()
    }
    let library = opened.get(userId)
    if (library) {
      // Most recently used last.
      opened.delete(userId)
      opened.set(userId, library)
      return library
    }
    library = (async () => {
      const path = memory ? ':memory:' : pathOf(userId)
      const db = openNodeSqlite(path)
      try {
        createTables(db)
        return { path, db, queue: Promise.resolve(), busy: 0, idle: [], reader: null }
      } catch (error) {
        db.close()
        throw error
      }
    })()
    library.catch(() => opened.delete(userId))
    opened.set(userId, library)
    void library.then(trim).catch(() => undefined)
    return library
  }

  /** The user's library, counted busy until `release`: never closed in between (`trim`). */
  async function acquire(userId: string): Promise<Library> {
    asking.set(userId, (asking.get(userId) ?? 0) + 1)
    try {
      const library = await libraryFor(userId)
      library.busy++
      return library
    } finally {
      const left = asking.get(userId)! - 1
      if (left === 0) asking.delete(userId)
      else asking.set(userId, left)
    }
  }

  /** Runs `op` on the user's library after its other writes, in one SQLite transaction. */
  async function exclusive<T>(userId: string, op: (db: SqliteDriver) => Promise<T>): Promise<T> {
    const library = await acquire(userId)
    try {
      const run = library.queue.then(async () => {
        library.db.exec('BEGIN IMMEDIATE')
        try {
          const result = await op(library.db)
          library.db.exec('COMMIT')
          return result
        } catch (error) {
          library.db.exec('ROLLBACK')
          throw error
        }
      })
      library.queue = run.catch(() => undefined)
      return await run
    } finally {
      release(library)
    }
  }

  /**
   * Reads the user's library in a snapshot of its own, beside whatever writes run meanwhile: on
   * the library's read-only connection, or a new one when another read holds it. In memory, on
   * the write connection, in turn with the writes.
   */
  async function snapshot<T>(userId: string, op: (db: SqliteDriver) => Promise<T>): Promise<T> {
    if (memory) return exclusive(userId, op)
    const library = await acquire(userId)
    let db: SqliteDriver | null = null
    let done = false
    try {
      db = library.reader ?? openNodeSqlite(library.path, { readOnly: true })
      library.reader = null
      db.exec('BEGIN')
      const result = await op(db)
      db.exec('COMMIT')
      done = true
      return result
    } finally {
      // Kept for the next read, unless one is kept already or this one failed midway.
      if (done && !library.reader && opened.has(userId)) library.reader = db
      else db?.close()
      release(library)
    }
  }

  const storage: SyncStorage = {
    read(userId, fn) {
      return snapshot(userId, (db) => {
        const { generation, head } = libraryOf(db)
        const read: LibraryRead = {
          generation,
          head,
          async rows(after, limit, graves = true) {
            return db
              .prepare(
                `SELECT tbl, id, hlc, body, seq FROM rows WHERE seq > ?${graves ? '' : ' AND body IS NOT NULL'} ORDER BY seq LIMIT ${Math.min(limit, 2 ** 31)}`,
              )
              .all(after)
              .map((row) => ({ ...rowOf(row), seq: Number(row['seq']) }) as StoredSyncRow)
          },
          async count(after, graves = true) {
            return Number(
              db
                .prepare(
                  `SELECT COUNT(*) AS n FROM rows WHERE seq > ?${graves ? '' : ' AND body IS NOT NULL'}`,
                )
                .get(after)!['n'],
            )
          },
        }
        return fn(read)
      })
    },

    write(userId, fn) {
      return exclusive(userId, async (db) => {
        let { generation, head } = libraryOf(db)
        const write: LibraryWrite = {
          get generation() {
            return generation
          },
          get head() {
            return head
          },
          async hlcOf(table: SyncedTable, id: string) {
            return db.prepare('SELECT hlc FROM rows WHERE tbl = ? AND id = ?').get(table, id)?.[
              'hlc'
            ] as string | undefined
          },
          async put(row: SyncRow) {
            head++
            db.prepare(
              'INSERT OR REPLACE INTO rows (tbl, id, hlc, body, seq) VALUES (?, ?, ?, ?, ?)',
            ).run(row.table, row.id, row.hlc, row.row ? JSON.stringify(row.row) : null, head)
          },
          async replace() {
            db.prepare('DELETE FROM rows').run()
            generation = randomUUID()
            head = 0
            return generation
          },
          async upload() {
            const row = db
              .prepare('SELECT upload_id, COUNT(*) AS parts FROM upload_parts GROUP BY upload_id')
              .get()
            return row ? { uploadId: row['upload_id'] as string, next: Number(row['parts']) } : null
          },
          async addPart(uploadId: string, part: number, rows: readonly SyncRow[]) {
            if (part === 0) db.prepare('DELETE FROM upload_parts').run()
            db.prepare('INSERT INTO upload_parts (upload_id, part, rows) VALUES (?, ?, ?)').run(
              uploadId,
              part,
              JSON.stringify(rows),
            )
          },
          async takeUpload() {
            const parts = db.prepare('SELECT rows FROM upload_parts ORDER BY part').all()
            db.prepare('DELETE FROM upload_parts').run()
            return parts.flatMap((part) => parse<SyncRow[]>(part['rows']))
          },
        }
        const result = await fn(write)
        db.prepare('UPDATE library SET generation = ?, head = ? WHERE id = 1').run(generation, head)
        return result
      })
    },
  }

  /** The user's chats, in their file beside the library (architecture/ai.md §7). */
  const chats: ChatStorage = {
    read: (userId, fn) => snapshot(userId, (db) => fn(chatsRead(db))),
    write: (userId, fn) => exclusive(userId, (db) => fn(chatsWrite(db))),
  }

  return {
    storage,
    chats,
    /** Where a user's file is (tests read it directly). */
    pathOf,

    /**
     * Deletes a user's file and its snapshot copy (account deletion: server.md §3.5); deleting
     * it again does nothing. Requests under way finish first; none makes the file again while the
     * account is gone (`userExists`). An account whose deletion then fails goes on, with an empty
     * library.
     */
    async deleteUser(userId: string) {
      deleting.add(userId)
      try {
        const library = opened.get(userId)
        opened.delete(userId)
        const open = library ? await library.catch(() => null) : null
        if (open) {
          // Writes chained meanwhile run before the file closes, and reads end.
          await idle(open)
          closeLibrary(open)
        }
        if (!memory) {
          const name = basename(pathOf(userId))
          const copies = options.snapshotDir ? [join(options.snapshotDir, name)] : []
          for (const file of [pathOf(userId), ...copies]) {
            for (const part of [file, `${file}-wal`, `${file}-shm`, `${file}.part`]) {
              rmSync(part, { force: true })
            }
          }
        }
        deleted.add(userId)
      } finally {
        deleting.delete(userId)
      }
    },

    /**
     * The files the user's library refers to (server.md §5): its rows', an unfinished upload's,
     * and those attached in their chats.
     * Null when the user has no library here, which reading doesn't make.
     */
    async referencedFiles(userId: string): Promise<Set<string> | null> {
      if (memory ? !opened.has(userId) : !existsSync(pathOf(userId))) return null
      return snapshot(userId, async (db) => {
        const files = new Set<string>()
        const add = (table: string, row: unknown) => {
          for (const id of filesOf(table as TableName, row as never)) files.add(id)
        }
        const tables = fileTables.map(() => '?').join(', ')
        for (const row of db
          .prepare(`SELECT tbl, body FROM rows WHERE tbl IN (${tables}) AND body IS NOT NULL`)
          .all(...fileTables)) {
          add(row['tbl'] as string, JSON.parse(row['body'] as string))
        }
        for (const part of db.prepare('SELECT rows FROM upload_parts').all()) {
          for (const row of JSON.parse(part['rows'] as string) as SyncRow[]) add(row.table, row.row)
        }
        for (const message of db
          .prepare("SELECT files FROM chat_messages WHERE files != '[]'")
          .all()) {
          for (const id of JSON.parse(message['files'] as string) as string[]) files.add(id)
        }
        return files
      })
    },

    /**
     * Copies every user's file into `snapshotDir`, for the host to back up (a live file copied as
     * it is can be torn): `node:sqlite`'s online backup, each file in one step, while the files
     * stay in use. Copies of files no longer there (a deleted account's) go. A file that can't be
     * copied keeps its last copy, and the others are copied still; the run then throws.
     */
    async snapshot() {
      const target = options.snapshotDir
      if (!target) throw new Error('No snapshot directory set')
      mkdirSync(target, { recursive: true })
      const sources = new Set(readdirSync(librariesDir).filter((name) => name.endsWith('.sqlite')))
      const failed: unknown[] = []
      for (const name of sources) {
        const path = join(librariesDir, name)
        let source: DatabaseSync
        try {
          source = new DatabaseSync(path, { readOnly: true })
        } catch (error) {
          if (existsSync(path)) failed.push(error) // Else deleted since the listing.
          continue
        }
        try {
          // In one step: copied in several, a file written meanwhile would start over each time.
          await copyDatabase(source, join(target, `${name}.part`), { rate: 2 ** 31 - 1 })
          // Deleted while it was copied: no copy of it is kept.
          if (existsSync(path)) renameSync(join(target, `${name}.part`), join(target, name))
          else rmSync(join(target, `${name}.part`), { force: true })
        } catch (error) {
          failed.push(error)
        } finally {
          source.close()
        }
      }
      // A copy whose file is gone (a deleted account), or a part a stopped run left.
      for (const name of readdirSync(target)) {
        if (name.endsWith('.part') || !existsSync(join(librariesDir, name))) {
          rmSync(join(target, name), { force: true })
        }
      }
      if (failed.length > 0) {
        throw new AggregateError(failed, `${failed.length} of ${sources.size} files not copied`)
      }
    },

    /** Closes every open file (the process is stopping). */
    async close() {
      for (const library of opened.values()) {
        const open = await library.catch(() => null)
        if (open) {
          await idle(open)
          closeLibrary(open)
        }
      }
      opened.clear()
    },
  }
}

export type SqliteLibraries = ReturnType<typeof createSqliteLibraries>
