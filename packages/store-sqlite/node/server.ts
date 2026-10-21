import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { backup as copyDatabase, DatabaseSync } from 'node:sqlite'
import { fileTables, filesOf, type SyncRow, type SyncedTable, type TableName } from '@keiko/core'
import type { LibraryRead, LibraryWrite, StoredSyncRow, SyncStorage } from '@keiko/data'
import type { SqliteDriver } from '../src/index.ts'
import { openNodeSqlite } from './index.ts'

export interface SqliteLibrariesOptions {
  dir: string
  /** In memory (tests): read on the write connection, in turn with the writes. */
  memory?: boolean
  keepOpen?: number
  snapshotDir?: string
  /**
   * Asked before a deleted user's file is made again: their account's deletion failed after the
   * file went, and the account goes on. Without it, a deleted user stays refused.
   */
  userExists?: (userId: string) => Promise<boolean>
}

interface Library {
  path: string
  db: SqliteDriver
  queue: Promise<unknown>
  busy: number
  idle: (() => void)[]
  reader: SqliteDriver | null
}

function release(library: Library) {
  library.busy--
  if (library.busy === 0) for (const done of library.idle.splice(0)) done()
}

function idle(library: Library): Promise<void> {
  if (library.busy === 0) return Promise.resolve()
  return new Promise((resolve) => library.idle.push(resolve))
}

function closeLibrary(library: Library) {
  library.reader?.close()
  library.reader = null
  library.db.close()
}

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
  // Backups were kept here by an older layout: dropped, with the space they took.
  db.exec('DROP TABLE IF EXISTS library_backups')
  db.exec('DROP TABLE IF EXISTS backup_rows')
  // Chats were too. Vacuumed, so no conversation stays in the file's free pages or its snapshots.
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'chats'").get()) {
    db.exec('DROP TABLE chats')
    db.exec('DROP TABLE IF EXISTS chat_messages')
    db.exec('VACUUM')
  }
  db.prepare('INSERT OR IGNORE INTO library (id, generation, head) VALUES (1, ?, 0)').run(
    randomUUID(),
  )
}

const parse = <T>(text: unknown) => JSON.parse(text as string) as T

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

/**
 * A user's writes take turns, each one SQLite transaction; reads open the file again, read-only,
 * and see a WAL snapshot, never waiting on a write.
 */
export function createSqliteLibraries(options: SqliteLibrariesOptions) {
  const memory = options.memory ?? false
  const keepOpen = memory ? Number.POSITIVE_INFINITY : (options.keepOpen ?? 64)
  const librariesDir = join(options.dir, 'libraries')
  if (!memory) mkdirSync(librariesDir, { recursive: true })
  const opened = new Map<string, Promise<Library>>()
  /** Asked for a file but not counted in `busy` yet: `trim` leaves those open. */
  const asking = new Map<string, number>()
  const deleting = new Set<string>()
  const deleted = new Set<string>()

  // Ids are UUIDs or Better Auth's. Any other character, upper case too (disks that ignore case),
  // becomes `%` and four hex digits, so two ids never share a name.
  const pathOf = (userId: string) =>
    join(
      librariesDir,
      `${userId.replaceAll(/[^a-z0-9_-]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}.sqlite`,
    )

  async function trim() {
    for (const [userId, library] of opened) {
      if (opened.size <= keepOpen) return
      const open = await library
      if (open.busy > 0 || asking.has(userId) || opened.get(userId) !== library) continue
      opened.delete(userId)
      closeLibrary(open)
    }
  }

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

  return {
    storage,
    pathOf,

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

    /** Null when the user has no library here: reading would make one. */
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
        return files
      })
    },

    // Online backup, each file in one step: a live file copied as it is can be torn. A file that
    // can't be copied keeps its last copy; the others are copied, then the run throws.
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
