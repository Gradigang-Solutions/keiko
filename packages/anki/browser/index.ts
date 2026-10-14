import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import type { ByteSource, CreateSqlite, OpenSqlite, Row, SqlValue } from '../src/index.ts'

/**
 * The reader's platform pieces in a browser (and anywhere WebAssembly runs): a file as a byte
 * source, read a slice at a time, and collections opened with sql.js in memory.
 */
export function blobSource(blob: Blob): ByteSource {
  return {
    size: blob.size,
    async read(offset, length) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer())
      if (bytes.length !== length) throw new Error('Unexpected end of the file')
      return bytes
    },
  }
}

/**
 * Opens collections with sql.js, its WebAssembly given as a URL (the app's own copy) or bytes.
 * sql.js can't register collations either, so, as on Node, the copy's schema swaps Anki's
 * `unicase` for `NOCASE`, and the copy is opened again with it.
 */
export function sqlJsOpener(wasm: { url: string } | { binary: ArrayBuffer }): OpenSqlite {
  let sql: Promise<SqlJsStatic> | undefined
  const load = () =>
    (sql ??= initSqlJs(
      'url' in wasm ? { locateFile: () => wasm.url } : { wasmBinary: wasm.binary },
    ))
  return async (bytes) => {
    const SQL = await load()
    let db: Database = new SQL.Database(bytes)
    try {
      db.exec('PRAGMA writable_schema = ON')
      db.exec(
        "UPDATE sqlite_master SET sql = replace(sql, 'COLLATE unicase', 'COLLATE NOCASE') " +
          "WHERE sql LIKE '%unicase%'",
      )
      db.exec('PRAGMA writable_schema = OFF')
      const fixed = db.export()
      db.close()
      db = new SQL.Database(fixed)
    } catch (error) {
      db.close()
      throw error
    }
    return {
      async all(query, params = []) {
        const statement = db.prepare(query)
        try {
          statement.bind(
            params.map((value) => (typeof value === 'bigint' ? Number(value) : value)) as (
              string | number | null | Uint8Array
            )[],
          )
          const rows: Row[] = []
          while (statement.step()) rows.push(statement.getAsObject() as Record<string, SqlValue>)
          return rows
        } finally {
          statement.free()
        }
      },
      async close() {
        db.close()
      },
    }
  }
}

/** New databases for the writer (`writeAnkiPackage`), with sql.js in memory. */
export function sqlJsCreator(wasm: { url: string } | { binary: ArrayBuffer }): CreateSqlite {
  let sql: Promise<SqlJsStatic> | undefined
  const load = () =>
    (sql ??= initSqlJs(
      'url' in wasm ? { locateFile: () => wasm.url } : { wasmBinary: wasm.binary },
    ))
  return async () => {
    const db: Database = new (await load()).Database()
    return {
      async exec(query) {
        db.exec(query)
      },
      async run(query, params) {
        db.run(
          query,
          params.map((value) => (typeof value === 'bigint' ? Number(value) : value)) as (
            string | number | null | Uint8Array
          )[],
        )
      },
      async bytes() {
        return db.export()
      },
      async close() {
        db.close()
      },
    }
  }
}
