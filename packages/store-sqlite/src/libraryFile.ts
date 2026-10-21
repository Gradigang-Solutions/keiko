import { Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { readZipDirectory, readZipEntry, type ByteSource, type ZipEntry } from '@keiko/anki'
import {
  FILE_MAX_SIZE,
  isFileHash,
  syncedTables,
  tableKinds,
  tableNames,
  type SyncRow,
} from '@keiko/core'
import type { SqliteDriver } from './driver.ts'
import { sqlTable } from './rows.ts'
import { LAYOUT } from './store.ts'

/**
 * A library file (`.keiko`, storage.md §7): a zip holding the library's database, its synced
 * rows only, and its media files, each named by its SHA-256.
 */
const DATABASE = 'library.sqlite'
const MEDIA = 'media/'

/** The library file isn't one: a refusal the user can read. */
export class LibraryFileError extends Error {
  override name = 'LibraryFileError'
}

/**
 * Leaves a copy of a library's database (`SqliteStore.copyInto`) with its synced rows only: no
 * device tables, derived tables (each device computes them), graves, pending changes or meta.
 */
export function trimLibraryCopy(db: SqliteDriver) {
  for (const table of tableNames) {
    if (tableKinds[table] !== 'synced') db.exec(`DELETE FROM ${sqlTable(table)}`)
  }
  db.exec('DELETE FROM graves')
  db.exec('DELETE FROM pending')
  db.exec('DELETE FROM meta')
  db.exec('VACUUM')
}

/** Rows read from a library file's database at a time. */
const PAGE = 1000

/**
 * The synced rows of a library file's database, a page at a time. The file is untrusted: it is
 * opened read-only and checked first, and only its synced tables are read (each row is checked
 * again as it's loaded).
 */
export async function* libraryFileRows(db: SqliteDriver): AsyncGenerator<SyncRow[]> {
  db.exec('PRAGMA trusted_schema = OFF')
  db.exec('PRAGMA query_only = ON')
  let layout: unknown
  try {
    const check = db.prepare('PRAGMA quick_check').all()
    if (check.length !== 1 || check[0]!['quick_check'] !== 'ok') throw new Error('damaged')
    const row = db.prepare(`SELECT body FROM system WHERE key = 'layout'`).get()
    layout = row ? JSON.parse(row['body'] as string) : undefined
  } catch {
    throw new LibraryFileError('This file isn’t a Keiko library, or it’s damaged')
  }
  // Layout 2's synced tables read the same (id, HLC, body): a library file saved before layout 3
  // (a backup) still opens, as `upgradeFromLayout2` keeps such a database.
  if (layout !== LAYOUT && layout !== 2) {
    throw new LibraryFileError('This library file was made by another version of Keiko')
  }
  for (const table of syncedTables) {
    for (let after = ''; ;) {
      let page
      try {
        page = db
          .prepare(
            `SELECT id, hlc, body FROM ${sqlTable(table)} WHERE id > ? ORDER BY id LIMIT ${PAGE}`,
          )
          .all(after)
      } catch {
        throw new LibraryFileError('This file isn’t a Keiko library, or it’s damaged')
      }
      if (page.length === 0) break
      after = page.at(-1)!['id'] as string
      yield page.map((row) => ({
        table,
        id: row['id'] as string,
        hlc: row['hlc'] as string,
        row: JSON.parse(row['body'] as string) as SyncRow['row'],
      }))
    }
  }
}

/**
 * Writes a library file from its database and its media, as a stream of chunks: the media are
 * read one at a time, never all in memory. The database is compressed; media (already compressed
 * images and sounds) are stored as they are.
 */
export function writeLibraryFile(
  database: Uint8Array,
  media: AsyncIterable<{ id: string; data: Uint8Array }>,
  write: (chunk: Uint8Array) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const zip = new Zip((error, chunk, final) => {
      if (error) return reject(error)
      write(chunk)
      if (final) resolve()
    })
    const entry = new ZipDeflate(DATABASE, { level: 6 })
    zip.add(entry)
    entry.push(database, true)
    void (async () => {
      for await (const { id, data } of media) {
        const file = new ZipPassThrough(`${MEDIA}${id}`)
        zip.add(file)
        file.push(data, true)
      }
      zip.end()
    })().catch(reject)
  })
}

/**
 * The largest database and file a library file may hold: what's past them isn't a library. A
 * file is at most what a server takes by default.
 */
const MAX_DATABASE = 1024 * 1024 * 1024

const notOne = () => new LibraryFileError('This file isn’t a Keiko library, or it’s damaged')

/** A library file opened: its database's bytes, and its files, read one at a time. */
export interface LibraryFile {
  database: Uint8Array
  /** The ids of the files it holds. */
  files: readonly string[]
  file(id: string): Promise<Uint8Array>
}

/**
 * Opens a library file from its central directory (random access: entries are read when asked,
 * whatever bytes they hold). Anything but the database and files named by their hash, or an entry
 * larger than a library's can be, refuses it.
 */
export async function openLibraryFile(source: ByteSource): Promise<LibraryFile> {
  let entries: Map<string, ZipEntry>
  try {
    entries = await readZipDirectory(source)
  } catch {
    throw notOne()
  }
  const files: string[] = []
  for (const [name, entry] of entries) {
    const id = name.startsWith(MEDIA) ? name.slice(MEDIA.length) : null
    if (name === DATABASE ? entry.size > MAX_DATABASE : !(id && isFileHash(id))) throw notOne()
    if (id && entry.size > FILE_MAX_SIZE) throw notOne()
    if (id) files.push(id)
  }
  const read = async (name: string) => {
    try {
      return await readZipEntry(source, entries.get(name)!)
    } catch {
      throw notOne()
    }
  }
  if (!entries.has(DATABASE)) throw notOne()
  return { database: await read(DATABASE), files, file: (id) => read(`${MEDIA}${id}`) }
}
