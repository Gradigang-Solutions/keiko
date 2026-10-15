import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { backup as copyDatabase, DatabaseSync } from 'node:sqlite'
import {
  projections as defaultProjections,
  reportError,
  type DeviceStore,
  type Projection,
  type StoredEvent,
  type Transaction,
} from '@keiko/core'
import {
  isAt,
  type PushedRun,
  type ReplaceNote,
  type StreamPoint,
  type StreamWrite,
  type SyncStorage,
} from '@keiko/data'
import { clearRowTables, openSqliteStore, type SqliteDriver } from '../src/index.ts'
import { openNodeSqlite } from './index.ts'

/** A backup's kind: Back up now (`manual`), or the history a force push or restore replaced. */
export type BackupKind = 'manual' | 'replaced'

/** A library backup (server.md §7.1): a point in a user's history. */
export interface Backup {
  id: string
  kind: BackupKind
  epoch: string
  head: number
  createdAt: Date
  /** What replaced the history a `replaced` backup holds; null for a manual one. */
  note: ReplaceNote | null
}

export interface SqliteLibrariesOptions {
  /** Where the users' files are (`<dir>/users/<userId>.sqlite`). */
  dir: string
  projections?: readonly Projection[]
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
 * A user's open file: its write connection, its store, the queue its writes take turns in, and a
 * read-only connection kept for the next read.
 */
interface Library {
  path: string
  db: SqliteDriver
  store: DeviceStore
  queue: Promise<unknown>
  busy: number
  reader: SqliteDriver | null
}

function closeLibrary(library: Library) {
  library.reader?.close()
  library.reader = null
  library.db.close()
}

/** The stream's own tables, beside the store's (which hold its events and projection). */
function createStreamTables(db: SqliteDriver) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS stream (id INTEGER PRIMARY KEY CHECK (id = 1), epoch TEXT NOT NULL, head INTEGER NOT NULL, origin TEXT)',
  )
  db.exec('CREATE TABLE IF NOT EXISTS runs (run_id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  db.exec(
    'CREATE TABLE IF NOT EXISTS upload_parts (upload_id TEXT NOT NULL, part INTEGER NOT NULL, events TEXT NOT NULL, runs TEXT NOT NULL, PRIMARY KEY (upload_id, part))',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS library_backups (id TEXT PRIMARY KEY, kind TEXT NOT NULL, epoch TEXT NOT NULL, head INTEGER NOT NULL, created_at INTEGER NOT NULL, note TEXT)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS archived_events (epoch TEXT NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (epoch, seq))',
  )
  // The stream's events are the store's log, read by `seq`.
  db.exec('CREATE INDEX IF NOT EXISTS events_seq ON events (seq) WHERE seq IS NOT NULL')
  db.prepare('INSERT OR IGNORE INTO stream (id, epoch, head, origin) VALUES (1, ?, 0, NULL)').run(
    randomUUID(),
  )
}

const parse = <T>(text: unknown) => JSON.parse(text as string) as T

function backupOf(row: Record<string, unknown>): Backup {
  return {
    id: row['id'] as string,
    kind: row['kind'] as BackupKind,
    epoch: row['epoch'] as string,
    head: Number(row['head']),
    createdAt: new Date(Number(row['created_at'])),
    note: row['note'] ? parse<ReplaceNote>(row['note']) : null,
  }
}

/** The stream's epoch, head and origin, as a connection to the user's file reads them. */
const streamOf = (db: { prepare(sql: string): { get(): unknown } }) => {
  const row = db.prepare('SELECT epoch, head, origin FROM stream WHERE id = 1').get() as Record<
    string,
    unknown
  >
  return {
    epoch: row['epoch'] as string,
    head: Number(row['head']),
    origin: row['origin'] ? parse<StreamPoint>(row['origin']) : null,
  }
}

/**
 * A transaction on `store` held open until `commit` or `rollback`: a write's appends are one
 * transaction of the store, whatever it does between them (as the memory server does).
 */
async function openTransaction(store: DeviceStore) {
  let decide!: (commit: boolean) => void
  const decided = new Promise<boolean>((resolve) => (decide = resolve))
  let opened!: (tx: Transaction) => void
  const ready = new Promise<Transaction>((resolve) => (opened = resolve))
  const done = store.transaction(async (tx) => {
    opened(tx)
    if (!(await decided)) throw new Error('Rolled back')
  })
  const tx = await Promise.race([ready, done.then(() => ready)])
  return {
    tx,
    async commit() {
      decide(true)
      await done
    },
    async rollback() {
      decide(false)
      await done.catch(() => undefined)
    },
  }
}

/**
 * Each user's library on the server as a SQLite file of its own (storage.md §7): the stream's
 * events and their projection (one `store-sqlite` store, without base tables), the stream's epoch
 * and head, its runs, a force push's parts, the backups and the archived epochs they point into.
 * One process serves them: a user's writes take turns in a queue, each one SQLite transaction
 * (the store's commits nest in it); reads open the file again, read-only, and see a snapshot
 * (WAL), never waiting on a write. The most recently used files stay open.
 */
export function createSqliteLibraries(options: SqliteLibrariesOptions) {
  const projections = options.projections ?? defaultProjections
  const keepOpen = options.keepOpen ?? 64
  const usersDir = join(options.dir, 'users')
  mkdirSync(usersDir, { recursive: true })
  const opened = new Map<string, Promise<Library>>()
  /**
   * Requests that asked for a user's file and haven't counted themselves in `busy` yet: a file
   * is never closed under one (`trim`).
   */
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
      usersDir,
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

  /**
   * A user's file, opened once and kept while in use, its projections brought up to date first:
   * pushes are checked against them, and a table an older version built may lack what the
   * current one reads (#57).
   */
  function libraryOf(userId: string): Promise<Library> {
    const refused = () => new Error(`User ${userId} is deleted`)
    if (deleting.has(userId)) return Promise.reject(refused())
    if (deleted.has(userId)) {
      return (async () => {
        if (!(await options.userExists?.(userId))) throw refused()
        deleted.delete(userId)
        return libraryOf(userId)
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
      const path = pathOf(userId)
      const db = openNodeSqlite(path)
      try {
        const store = openSqliteStore(db, {
          projections,
          baseTables: false,
          onListenerError: reportError,
        })
        createStreamTables(db)
        const built = await store.projectionVersions()
        const outdated = projections
          .filter((projection) => built[projection.name] !== projection.version)
          .map((projection) => projection.name)
        if (outdated.length > 0) await store.rebuildProjections(outdated)
        return { path, db, store, queue: Promise.resolve(), busy: 0, reader: null }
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

  /**
   * The user's file, counted busy until `release`: from the moment it's asked for, so it's never
   * closed in between (`trim`).
   */
  async function acquire(userId: string): Promise<Library> {
    asking.set(userId, (asking.get(userId) ?? 0) + 1)
    try {
      const library = await libraryOf(userId)
      library.busy++
      return library
    } finally {
      const left = asking.get(userId)! - 1
      if (left === 0) asking.delete(userId)
      else asking.set(userId, left)
    }
  }

  /** Runs `op` on the user's file after their other writes, in one SQLite transaction. */
  async function exclusive<T>(userId: string, op: (library: Library) => Promise<T>): Promise<T> {
    const library = await acquire(userId)
    const run = library.queue.then(async () => {
      library.db.exec('BEGIN IMMEDIATE')
      try {
        const result = await op(library)
        library.db.exec('COMMIT')
        return result
      } catch (error) {
        library.db.exec('ROLLBACK')
        throw error
      }
    })
    library.queue = run.catch(() => undefined)
    try {
      return await run
    } finally {
      library.busy--
    }
  }

  /**
   * Reads the user's file in a snapshot of its own, beside whatever writes run meanwhile: on the
   * library's read-only connection, or a new one when another read holds it.
   */
  async function snapshot<T>(userId: string, op: (db: SqliteDriver) => Promise<T>): Promise<T> {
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
      library.busy--
    }
  }

  const storage: SyncStorage = {
    read(userId, fn) {
      return snapshot(userId, (db) => {
        const { epoch, head } = streamOf(db)
        return fn({
          epoch,
          head,
          async events(after, limit) {
            return db
              .prepare('SELECT body FROM events WHERE seq > ? AND seq <= ? ORDER BY seq LIMIT ?')
              .all(after, head, limit)
              .map((row) => parse<StoredEvent>(row['body']))
          },
          async run(runId) {
            const row = db.prepare('SELECT body FROM runs WHERE run_id = ?').get(runId)
            return row ? parse<PushedRun>(row['body']) : undefined
          },
        })
      })
    },

    write(userId, fn) {
      return exclusive(userId, async ({ db, store }) => {
        let { epoch, head, origin } = streamOf(db)
        // Assigned by the write's methods (an assertion: TypeScript would narrow it to null).
        let open = null as Awaited<ReturnType<typeof openTransaction>> | null
        /** Events `append` added in `open`: a `replace` rolls them back. */
        let appended = 0
        const write: StreamWrite = {
          get epoch() {
            return epoch
          },
          get head() {
            return head
          },
          get origin() {
            return origin
          },
          async hasRun(runId) {
            return Boolean(db.prepare('SELECT 1 AS found FROM runs WHERE run_id = ?').get(runId))
          },
          async append(event) {
            open ??= await openTransaction(store)
            await open.tx.append(event)
            head++
            appended++
          },
          async appendUnchecked(event) {
            db.prepare('INSERT INTO events (id, seq, hlc, body) VALUES (?, ?, ?, ?)').run(
              event.id,
              event.seq,
              event.meta.hlc,
              JSON.stringify(event),
            )
            head++
          },
          async addRuns(runs) {
            for (const run of runs) {
              db.prepare('INSERT INTO runs (run_id, body) VALUES (?, ?)').run(
                run.runId,
                JSON.stringify(run),
              )
            }
          },
          async replace(note, restores) {
            // What this write appended goes: the new epoch starts from nothing.
            await open?.rollback()
            open = null
            head -= appended
            appended = 0
            // The replaced epoch's events stay restorable (server.md §7.1), as a `replaced`
            // backup saying what replaced them, unless a backup holds that place already (one
            // per point).
            const held = db
              .prepare('SELECT epoch, head FROM library_backups WHERE head = ?')
              .all(head)
              .some((backup) =>
                isAt(
                  { epoch, head, origin },
                  { epoch: backup['epoch'] as string, head: Number(backup['head']) },
                ),
              )
            if (head > 0 && !held) {
              db.prepare(
                "INSERT INTO library_backups (id, kind, epoch, head, created_at, note) VALUES (?, 'replaced', ?, ?, ?, ?)",
              ).run(randomUUID(), epoch, head, Date.now(), JSON.stringify(note))
            }
            // Archived only when a backup points into this epoch: one held through the place
            // it restored points into the epoch it came from, archived already.
            if (db.prepare('SELECT 1 AS found FROM library_backups WHERE epoch = ?').get(epoch)) {
              db.prepare(
                'INSERT OR IGNORE INTO archived_events (epoch, seq, body) SELECT ?, seq, body FROM events WHERE seq IS NOT NULL',
              ).run(epoch)
            }
            db.prepare('DELETE FROM events').run()
            db.prepare('DELETE FROM runs').run()
            clearRowTables(db)
            epoch = randomUUID()
            head = 0
            origin = restores ?? null
            return epoch
          },
          async upload() {
            const row = db
              .prepare('SELECT upload_id, COUNT(*) AS parts FROM upload_parts GROUP BY upload_id')
              .get()
            return row ? { uploadId: row['upload_id'] as string, next: Number(row['parts']) } : null
          },
          async addPart(uploadId, part, events, runs) {
            if (part === 0) db.prepare('DELETE FROM upload_parts').run()
            db.prepare(
              'INSERT INTO upload_parts (upload_id, part, events, runs) VALUES (?, ?, ?, ?)',
            ).run(uploadId, part, JSON.stringify(events), JSON.stringify(runs))
          },
          async takeUpload() {
            const parts = db.prepare('SELECT events, runs FROM upload_parts ORDER BY part').all()
            db.prepare('DELETE FROM upload_parts').run()
            return {
              events: parts.flatMap((part) => parse<StoredEvent[]>(part['events'])),
              runs: parts.flatMap((part) => parse<PushedRun[]>(part['runs'])),
            }
          },
          async dropUpload() {
            db.prepare('DELETE FROM upload_parts').run()
          },
        }
        try {
          const result = await fn(write)
          await open?.commit()
          db.prepare('UPDATE stream SET epoch = ?, head = ?, origin = ? WHERE id = 1').run(
            epoch,
            head,
            origin === null ? null : JSON.stringify(origin),
          )
          return result
        } catch (error) {
          await open?.rollback()
          throw error
        }
      })
    },

    /**
     * The store of the user's stream, for tests to look into: each call counts the file in use
     * until it settles, so it's never closed under one. `subscribe`, the one call answered at
     * once, goes straight to the store.
     */
    async projection(userId) {
      const { store } = await libraryOf(userId)
      return new Proxy(store, {
        get(target, key) {
          const value = Reflect.get(target, key) as unknown
          if (typeof value !== 'function') return value
          if (key === 'subscribe') return value.bind(target)
          return async (...args: unknown[]) => {
            const library = await acquire(userId)
            try {
              const method = Reflect.get(library.store, key) as (...args: unknown[]) => unknown
              return await method.apply(library.store, args)
            } finally {
              library.busy--
            }
          }
        },
      })
    },
  }

  /**
   * Library backups (server.md §7.1). A backup is a point in a stream's history: an epoch and a
   * head. History within an epoch is append-only and a replaced epoch's events are archived, so
   * the point is all a restore needs; files are content-addressed and stay.
   */
  const backups = {
    async list(userId: string): Promise<Backup[]> {
      return snapshot(userId, async (db) =>
        db
          .prepare('SELECT * FROM library_backups ORDER BY created_at DESC, id')
          .all()
          .map(backupOf),
      )
    },

    /**
     * A backup of the stream as it is (Back up now): the one there already when a backup points
     * at this very place (one per point), `empty` when the stream holds nothing yet.
     */
    create(userId: string, now = new Date()): Promise<Backup | 'empty'> {
      return exclusive(userId, async ({ db }) => {
        const here = streamOf(db)
        if (here.head === 0) return 'empty'
        const existing = db
          .prepare('SELECT * FROM library_backups WHERE head = ? ORDER BY created_at, id')
          .all(here.head)
          .find((row) => isAt(here, { epoch: row['epoch'] as string, head: Number(row['head']) }))
        if (existing) return backupOf(existing)
        const id = randomUUID()
        db.prepare(
          "INSERT INTO library_backups (id, kind, epoch, head, created_at, note) VALUES (?, 'manual', ?, ?, ?, NULL)",
        ).run(id, here.epoch, here.head, now.getTime())
        return backupOf(db.prepare('SELECT * FROM library_backups WHERE id = ?').get(id)!)
      })
    },

    /**
     * Deletes a backup, and the archived events of its epoch when no other backup points into
     * it. Deleting it again changes nothing.
     */
    delete(userId: string, backupId: string): Promise<boolean> {
      return exclusive(userId, async ({ db }) => {
        const found = db.prepare('SELECT epoch FROM library_backups WHERE id = ?').get(backupId)
        if (!found) return false
        db.prepare('DELETE FROM library_backups WHERE id = ?').run(backupId)
        const epoch = found['epoch'] as string
        if (!db.prepare('SELECT 1 AS found FROM library_backups WHERE epoch = ?').get(epoch)) {
          db.prepare('DELETE FROM archived_events WHERE epoch = ?').run(epoch)
        }
        return true
      })
    },

    /**
     * A backup's point and the history up to it, in order: from the stream, or the archive once
     * replaced. Read in one snapshot, and whole or not at all (null): a restore never rebuilds
     * part of one.
     */
    historyOf(
      userId: string,
      backupId: string,
    ): Promise<{ epoch: string; head: number; at: Date; events: StoredEvent[] } | null> {
      return snapshot(userId, async (db) => {
        const backup = db.prepare('SELECT * FROM library_backups WHERE id = ?').get(backupId)
        if (!backup) return null
        const { epoch, head } = backupOf(backup)
        const current = streamOf(db).epoch === epoch
        const events = (
          current
            ? db.prepare('SELECT body FROM events WHERE seq <= ? ORDER BY seq').all(head)
            : db
                .prepare(
                  'SELECT body FROM archived_events WHERE epoch = ? AND seq <= ? ORDER BY seq',
                )
                .all(epoch, head)
        ).map((row) => parse<StoredEvent>(row['body']))
        if (events.length !== head) return null
        return { epoch, head, at: backupOf(backup).createdAt, events }
      })
    },
  }

  return {
    storage,
    backups,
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
          while (open.busy > 0) {
            await open.queue
            await new Promise((resolve) => setTimeout(resolve, 5))
          }
          closeLibrary(open)
        }
        const name = basename(pathOf(userId))
        const copies = options.snapshotDir ? [join(options.snapshotDir, name)] : []
        for (const file of [pathOf(userId), ...copies]) {
          for (const part of [file, `${file}-wal`, `${file}-shm`, `${file}.part`]) {
            rmSync(part, { force: true })
          }
        }
        deleted.add(userId)
      } finally {
        deleting.delete(userId)
      }
    },

    /**
     * Copies every user's file into `snapshotDir`, for the host to back up (a live file copied as
     * it is can be torn): `node:sqlite`'s online backup, each file in one step, while the files stay in use.
     * Copies of files no longer there (a deleted account's) go. A file that can't be copied keeps
     * its last copy, and the others are copied still; the run then throws.
     */
    async snapshot() {
      const target = options.snapshotDir
      if (!target) throw new Error('No snapshot directory set')
      mkdirSync(target, { recursive: true })
      const sources = new Set(readdirSync(usersDir).filter((name) => name.endsWith('.sqlite')))
      const failed: unknown[] = []
      for (const name of sources) {
        const path = join(usersDir, name)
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
        if (name.endsWith('.part') || !existsSync(join(usersDir, name))) {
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
        await open?.queue
        if (open) closeLibrary(open)
      }
      opened.clear()
    },
  }
}

export type SqliteLibraries = ReturnType<typeof createSqliteLibraries>
export type SqliteBackups = SqliteLibraries['backups']
