import type sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { ByteSource, CreateSqlite, OpenSqlite, Row, SqlValue } from '../src/index.ts'

/** How much a small read takes in at once: the reads after it are served from memory. */
const READ_AHEAD = 4 << 20

/**
 * The reader's platform pieces in a browser (and anywhere WebAssembly runs): a file as a byte
 * source, read a slice at a time, and collections opened with SQLite's WebAssembly build in
 * memory.
 *
 * Reading a slice of a file costs a few milliseconds however small it is (on a phone, about as
 * much for 30 bytes as for 4 MB), and a package's media are read in order, two small reads each
 * (an entry's header, then its bytes): a small read takes in `READ_AHEAD` bytes from there, and
 * the next ones within them cost nothing. A large read (the collection) is read as asked and
 * not kept.
 */
export function blobSource(blob: Blob): ByteSource {
  let ahead: { start: number; bytes: Uint8Array } | null = null
  const slice = async (start: number, end: number) =>
    new Uint8Array(await blob.slice(start, end).arrayBuffer())
  return {
    size: blob.size,
    async read(offset, length) {
      let bytes: Uint8Array
      if (length >= READ_AHEAD) bytes = await slice(offset, offset + length)
      else {
        // Its own window, kept in hand: another read may take `ahead` over meanwhile.
        let window = ahead
        if (
          !window ||
          offset < window.start ||
          offset + length > window.start + window.bytes.length
        ) {
          window = { start: offset, bytes: await slice(offset, offset + READ_AHEAD) }
          ahead = window
        }
        const at = offset - window.start
        bytes = window.bytes.slice(at, at + length)
      }
      if (bytes.length !== length) throw new Error('Unexpected end of the file')
      return bytes
    },
  }
}

/** SQLite's WebAssembly build, as the platform loads it once (the web app's worker has it). */
export type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>
type Database = InstanceType<Sqlite3['oo1']['DB']>

/**
 * The file's bytes as an in-memory database can open them. Anki's desktop app keeps its collection
 * in write-ahead-log mode (header bytes 18 and 19 set to 2), and a package copies them as they
 * are; a database in memory has no log, so SQLite refuses it (`SQLITE_CANTOPEN`). A package holds
 * no log file, so the main file has everything: a copy marked for the rollback journal (1) reads
 * the same.
 */
function withoutLog(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 20 || (bytes[18] !== 2 && bytes[19] !== 2)) return bytes
  const copy = bytes.slice()
  copy[18] = 1
  copy[19] = 1
  return copy
}

/** A database in memory holding a copy of `bytes`. */
function inMemory(sqlite3: Sqlite3, bytes: Uint8Array): Database {
  const db = new sqlite3.oo1.DB()
  const pointer = sqlite3.wasm.allocFromTypedArray(withoutLog(bytes))
  const { capi } = sqlite3
  try {
    db.checkRc(
      capi.sqlite3_deserialize(
        db.pointer!,
        'main',
        pointer,
        bytes.byteLength,
        bytes.byteLength,
        capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
      ),
    )
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

const bound = (params: readonly SqlValue[]) =>
  params.map((value) => (typeof value === 'bigint' ? Number(value) : value)) as (
    string | number | null | Uint8Array
  )[]

/**
 * Opens collections with SQLite's WebAssembly build, in memory (`load` gives the module the
 * platform loaded). As on Node, the copy's schema swaps Anki's `unicase` for `NOCASE`, and the
 * copy is opened again with it.
 */
export function sqliteWasmOpener(load: () => Promise<Sqlite3>): OpenSqlite {
  return async (bytes) => {
    const sqlite3 = await load()
    let db = inMemory(sqlite3, bytes)
    try {
      db.exec('PRAGMA writable_schema = ON')
      db.exec(
        "UPDATE sqlite_master SET sql = replace(sql, 'COLLATE unicase', 'COLLATE NOCASE') " +
          "WHERE sql LIKE '%unicase%'",
      )
      db.exec('PRAGMA writable_schema = OFF')
      const fixed = sqlite3.capi.sqlite3_js_db_export(db)
      db.close()
      db = inMemory(sqlite3, fixed)
    } catch (error) {
      db.close()
      throw error
    }
    return {
      async all(query, params = []) {
        return db.selectObjects(query, bound(params)) as Row[]
      },
      async close() {
        db.close()
      },
    }
  }
}

/** New databases for the writer (`writeAnkiPackage`), with SQLite's WebAssembly build in memory. */
export function sqliteWasmCreator(load: () => Promise<Sqlite3>): CreateSqlite {
  return async () => {
    const sqlite3 = await load()
    const db = new sqlite3.oo1.DB()
    return {
      async exec(query) {
        db.exec(query)
      },
      async run(query, params) {
        db.exec({ sql: query, bind: bound(params) })
      },
      async bytes() {
        return sqlite3.capi.sqlite3_js_db_export(db)
      },
      async close() {
        db.close()
      },
    }
  }
}
