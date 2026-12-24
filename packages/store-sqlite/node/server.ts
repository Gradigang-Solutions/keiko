import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { backup as copyDatabase, DatabaseSync } from 'node:sqlite'
import {
  fileTables,
  filesInUse,
  keptFiles,
  type Row,
  type SyncRow,
  type SyncedTable,
  type TableName,
} from '@keiko/core'
import type { LibraryRead, LibraryWrite, StoredSyncRow, SyncStorage } from '@keiko/data'
import type { SqliteDriver } from '../src/index.ts'
import { openNodeSqlite } from './index.ts'
import { createFilePool } from './pool.ts'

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
  reader: SqliteDriver | null
}

const refused = (userId: string) => new Error(`User ${userId} is deleted`)

function closeLibrary(library: Library) {
  library.reader?.close()
  library.reader = null
  library.db.close()
}

const SERVER_LAYOUT = 1

const COMPACT_FREE_BYTES = 8 * 1024 * 1024

const PAGE_SIZE = 16 * 1024

function createTables(db: SqliteDriver) {
  const layout = Number(db.prepare('PRAGMA user_version').get()!['user_version'])
  if (layout > SERVER_LAYOUT) {
    throw new Error(`This user's file has layout ${layout}; this server reads ${SERVER_LAYOUT}`)
  }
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
  if (layout < SERVER_LAYOUT) db.exec(`PRAGMA user_version = ${SERVER_LAYOUT}`)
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
  const deleted = new Set<string>()

  // Ids are UUIDs or Better Auth's. Any other character, upper case too (disks that ignore case),
  // becomes `%` and four hex digits, so two ids never share a name.
  const pathOf = (userId: string) =>
    join(
      librariesDir,
      `${userId.replaceAll(/[^a-z0-9_-]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}.sqlite`,
    )

  const pool = createFilePool<Library>({
    keepOpen,
    refused,
    close: closeLibrary,
    async open(userId) {
      const path = memory ? ':memory:' : pathOf(userId)
      const db = openNodeSqlite(path, { pageSize: PAGE_SIZE })
      try {
        db.exec(`PRAGMA journal_size_limit = ${COMPACT_FREE_BYTES}`)
        createTables(db)
        return { path, db, queue: Promise.resolve(), reader: null }
      } catch (error) {
        db.close()
        throw error
      }
    },
  })

  async function use<T>(userId: string, fn: (library: Library) => Promise<T>): Promise<T> {
    if (deleted.has(userId)) {
      if (!(await options.userExists?.(userId))) throw refused(userId)
      deleted.delete(userId)
    }
    return pool.use(userId, fn)
  }

  function exclusive<T>(userId: string, op: (db: SqliteDriver) => Promise<T>): Promise<T> {
    return use(userId, (library) => {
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
      return run
    })
  }

  function snapshot<T>(userId: string, op: (db: SqliteDriver) => Promise<T>): Promise<T> {
    if (memory) return exclusive(userId, op)
    return use(userId, async (library) => {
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
        if (done && !library.reader) library.reader = db
        else db?.close()
      }
    })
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

    // Writes chained meanwhile run before the file closes, and reads end.
    deleteUser(userId: string) {
      return pool.delete(userId, () => {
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
      })
    },

    async compact(userId: string): Promise<boolean> {
      if (memory || !existsSync(pathOf(userId))) return false
      return use(userId, (library) => {
        const run = library.queue.then(() => {
          const pragma = (name: string) =>
            Number(library.db.prepare(`PRAGMA ${name}`).get()?.[name] ?? 0)
          const page = pragma('page_size')
          const free = pragma('freelist_count') * page
          const resize = page !== PAGE_SIZE
          if (!resize && (free < COMPACT_FREE_BYTES || free * 4 < pragma('page_count') * page)) {
            return false
          }
          library.reader?.close()
          library.reader = null
          if (resize) {
            library.db.exec('PRAGMA journal_mode = DELETE')
            try {
              library.db.exec(`PRAGMA page_size = ${PAGE_SIZE}`)
              library.db.exec('VACUUM')
            } finally {
              library.db.exec('PRAGMA journal_mode = WAL')
            }
          } else {
            library.db.exec('VACUUM')
            library.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
          }
          return true
        })
        library.queue = run.catch(() => undefined)
        return run
      })
    },

    sizeOf(userId: string): number {
      if (memory) return 0
      return [pathOf(userId), `${pathOf(userId)}-wal`].reduce(
        (total, file) => total + (statSync(file, { throwIfNoEntry: false })?.size ?? 0),
        0,
      )
    },

    async rowCounts(userId: string): Promise<Record<string, number> | null> {
      if (memory ? !pool.has(userId) : !existsSync(pathOf(userId))) return null
      return snapshot(userId, async (db) =>
        Object.fromEntries(
          db
            .prepare('SELECT tbl, COUNT(*) AS n FROM rows WHERE body IS NOT NULL GROUP BY tbl')
            .all()
            .map((row) => [row['tbl'] as string, Number(row['n'])]),
        ),
      )
    },

    /** Null when the user has no library here: reading would make one. */
    async referencedFiles(userId: string, now = Date.now()): Promise<Set<string> | null> {
      if (memory ? !pool.has(userId) : !existsSync(pathOf(userId))) return null
      return snapshot(userId, async (db) => {
        const files = new Set<string>()
        const add = (table: string, row: unknown) => {
          for (const id of keptFiles(table as TableName, row as never, now)) files.add(id)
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

    async filesInUse(userId: string, now = Date.now()): Promise<Set<string> | null> {
      if (memory ? !pool.has(userId) : !existsSync(pathOf(userId))) return null
      return snapshot(userId, async (db) => {
        const rows = {
          cards: [],
          notes: [],
          noteTypes: [],
          media: [],
          materials: [],
          proposals: [],
        } as {
          [T in keyof Parameters<typeof filesInUse>[0]]: Row<T>[]
        }
        const tables = Object.keys(rows)
        for (const row of db
          .prepare(
            `SELECT tbl, body FROM rows WHERE tbl IN (${tables.map(() => '?').join(', ')}) AND body IS NOT NULL`,
          )
          .all(...tables)) {
          ;(rows[row['tbl'] as keyof typeof rows] as unknown[]).push(
            JSON.parse(row['body'] as string),
          )
        }
        return filesInUse(rows, now)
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

    close: pool.close,
  }
}

export type SqliteLibraries = ReturnType<typeof createSqliteLibraries>
