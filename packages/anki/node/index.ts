import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { ByteSource, CreateSqlite, OpenSqlite, Row } from '../src/index.ts'

/**
 * The reader's platform pieces on Node (tests, the server, MCP): a file as a byte source, and
 * collections opened with `node:sqlite` from a temporary file.
 */
export async function fileSource(path: string): Promise<ByteSource & { close(): Promise<void> }> {
  const handle = await open(path, 'r')
  const { size } = await handle.stat()
  return {
    size,
    async read(offset, length) {
      const buffer = new Uint8Array(length)
      let read = 0
      while (read < length) {
        const { bytesRead } = await handle.read(buffer, read, length - read, offset + read)
        if (bytesRead === 0) throw new Error(`Unexpected end of ${path}`)
        read += bytesRead
      }
      return buffer
    },
    close: () => handle.close(),
  }
}

/**
 * `node:sqlite` can't register collations, so the private copy's schema swaps Anki's `unicase`
 * for `NOCASE` before it's opened read-only (see `OpenSqlite`).
 */
export const openNodeSqlite: OpenSqlite = async (bytes) => {
  const dir = await mkdtemp(join(tmpdir(), 'keiko-anki-'))
  const file = join(dir, 'collection.sqlite')
  let db: DatabaseSync
  try {
    await writeFile(file, bytes)
    const schema = new DatabaseSync(file, { defensive: false })
    try {
      schema.exec('PRAGMA writable_schema = ON')
      schema
        .prepare(
          "UPDATE sqlite_master SET sql = replace(sql, 'COLLATE unicase', 'COLLATE NOCASE') " +
            "WHERE sql LIKE '%unicase%'",
        )
        .run()
      schema.exec('PRAGMA writable_schema = OFF')
    } finally {
      schema.close()
    }
    db = new DatabaseSync(file, { readOnly: true })
  } catch (error) {
    // Not a database, or a broken one: the copy goes, as close() would remove it.
    await rm(dir, { recursive: true, force: true })
    throw error
  }
  return {
    async all(sql, params = []) {
      return db.prepare(sql).all(...(params as SQLInputValue[])) as Row[]
    },
    async close() {
      db.close()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

/** A new database for the writer (`writeAnkiPackage`), in a temporary file. */
export const createNodeSqlite: CreateSqlite = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'keiko-anki-write-'))
  const file = join(dir, 'collection.sqlite')
  const db = new DatabaseSync(file)
  let isOpen = true
  return {
    async exec(sql) {
      db.exec(sql)
    },
    async run(sql, params) {
      db.prepare(sql).run(...(params as SQLInputValue[]))
    },
    async bytes() {
      db.close()
      isOpen = false
      return new Uint8Array(await readFile(file))
    },
    async close() {
      if (isOpen) db.close()
      await rm(dir, { recursive: true, force: true })
    },
  }
}
