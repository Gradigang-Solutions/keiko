import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm'
import { preparedOnce, type SqlValue, type SqliteDriver } from '../src/index.ts'

/** A database of the WebAssembly build as a driver: synchronous, as every driver is. */
function driverOf(db: Database): SqliteDriver {
  return {
    exec: (sql) => void db.exec(sql),
    prepare: preparedOnce((sql) => {
      const statement = db.prepare(sql)
      const bound = (params: SqlValue[]) => {
        statement.reset(true)
        if (params.length > 0) statement.bind(params)
        return statement
      }
      return {
        run(...params) {
          bound(params).step()
          statement.reset(true)
        },
        get(...params) {
          const found = bound(params).step()
            ? (statement.get({}) as Record<string, SqlValue>)
            : undefined
          statement.reset(true)
          return found
        },
        all(...params) {
          const rows: Record<string, SqlValue>[] = []
          const running = bound(params)
          while (running.step()) rows.push(statement.get({}) as Record<string, SqlValue>)
          statement.reset(true)
          return rows
        },
      }
    }),
    close: () => db.close(),
  }
}

let module: ReturnType<typeof sqlite3InitModule> | undefined
/** SQLite's WebAssembly build, loaded once for the worker: the Anki reader opens packages with it too. */
export const loadSqliteWasm = () => (module ??= sqlite3InitModule())
const load = loadSqliteWasm

type Pool = Awaited<ReturnType<Awaited<ReturnType<typeof load>>['installOpfsSAHPoolVfs']>>
const pools = new Map<string, Promise<Pool>>()

/** A pool, installed once per worker (its files are this worker's until it goes). */
function poolOf(name: string, clear: boolean): Promise<Pool> {
  let pool = pools.get(name)
  if (!pool) {
    pool = load().then((sqlite3) =>
      sqlite3.installOpfsSAHPoolVfs({ name, clearOnInit: clear, initialCapacity: 16 }),
    )
    pools.set(name, pool)
  }
  return pool
}

/**
 * A database in the origin's private file system, through `opfs-sahpool` (storage.md §6): only
 * in a worker, no COOP/COEP headers needed, one tab at a time (the pool opens its files
 * exclusively). `pool` names the pool's directory; `clear` empties it first (a scratch pool).
 */
export async function openOpfsSqlite(
  path: string,
  {
    pool = 'keiko',
    clear = false,
    plain = false,
  }: {
    pool?: string
    clear?: boolean
    /**
     * A file opened briefly (a library file's copy): no write-ahead log, so what's in it is in the
     * file itself once closed.
     */
    plain?: boolean
  } = {},
): Promise<SqliteDriver> {
  const vfs = await poolOf(pool, clear)
  // Room for this database and its write-ahead log, besides those already in the pool.
  await vfs.reserveMinimumCapacity(vfs.getFileCount() + 4)
  const db = new vfs.OpfsSAHPoolDb(path)
  if (plain) return driverOf(db)
  // The pool holds its files exclusively anyway: keeping the lock lets SQLite keep its page
  // cache between statements, instead of checking the file again before each read.
  db.exec('PRAGMA locking_mode = EXCLUSIVE')
  db.exec('PRAGMA cache_size = -65536')
  // A commit appends to the write-ahead log (possible without shared memory once the lock is
  // exclusive) instead of writing and deleting a journal file.
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = NORMAL')
  return driverOf(db)
}

/** A database in memory, on the same build (tests in a browser, a scratch library). */
export async function openMemorySqlite(): Promise<SqliteDriver> {
  const sqlite3 = await load()
  return driverOf(new sqlite3.oo1.DB(':memory:'))
}

/**
 * Files of a pool beside its databases (a library file's copy): made room for, read out as bytes,
 * written from bytes, removed.
 */
export async function opfsFiles(pool = 'keiko') {
  const vfs = await poolOf(pool, false)
  return {
    /** Room for `count` more files (a copy `VACUUM INTO` makes). */
    reserve: (count: number) => vfs.reserveMinimumCapacity(vfs.getFileCount() + count),
    read: (path: string) => vfs.exportFile(path),
    write: (path: string, bytes: Uint8Array) => vfs.importDb(path, bytes),
    remove: (path: string) => void vfs.unlink(path),
  }
}
