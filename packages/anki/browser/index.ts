import type sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { ByteSource, CreateSqlite, OpenSqlite, Row, SqlValue } from '../src/index.ts'

/** Reads after a small one, within it, are served from memory. */
const READ_AHEAD = 4 << 20

// A slice costs a few ms however small (on a phone, 30 bytes as much as 4 MB), and media are read in
// order, two small reads each: a small read takes in `READ_AHEAD` bytes. A large read isn't kept.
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

export type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>
type Database = InstanceType<Sqlite3['oo1']['DB']>

/**
 * Anki's desktop app keeps its collection in WAL mode (header bytes 18 and 19 set to 2), which an
 * in-memory database refuses (`SQLITE_CANTOPEN`). A package has no log file, so marking it for the
 * rollback journal (1) reads the same.
 */
function withoutLog(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 20 || (bytes[18] !== 2 && bytes[19] !== 2)) return bytes
  const copy = bytes.slice()
  copy[18] = 1
  copy[19] = 1
  return copy
}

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

/** As on Node, the copy's schema swaps Anki's `unicase` for `NOCASE`. */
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
