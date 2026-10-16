import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { StoredEvent } from '@keiko/core'
import {
  libraryFileEvents,
  preparedOnce,
  openLibraryFile,
  trimLibraryCopy,
  writeLibraryFile,
  type SqlValue,
  type SqliteDriver,
  type SqliteStore,
} from '../src/index.ts'

/**
 * A SQLite database on Node (`node:sqlite`): a file, or `:memory:`; `readOnly` for a reader beside
 * the file's writer. Its statements are prepared once per text.
 */
export function openNodeSqlite(path: string, options: { readOnly?: boolean } = {}): SqliteDriver {
  const db = new DatabaseSync(path, { readOnly: options.readOnly ?? false })
  // A store is the only writer of its file; WAL lets a backup or a reader in another process
  // see committed data meanwhile.
  if (path !== ':memory:' && !options.readOnly) db.exec('PRAGMA journal_mode = WAL')
  return {
    exec: (sql) => db.exec(sql),
    prepare: preparedOnce((sql) => {
      const statement = db.prepare(sql)
      return {
        run: (...params) => void statement.run(...params),
        get: (...params) => statement.get(...params) as Record<string, SqlValue> | undefined,
        all: (...params) => statement.all(...params) as Record<string, SqlValue>[],
      }
    }),
    close: () => db.close(),
  }
}

/**
 * A library file (`.keiko`) of `store`, on Node: its database copied to a file of its own,
 * trimmed of this device's data, then zipped with `media`.
 */
export async function writeNodeLibraryFile(
  store: SqliteStore,
  media: AsyncIterable<{ id: string; data: Uint8Array }>,
): Promise<Uint8Array> {
  const dir = mkdtempSync(join(tmpdir(), 'keiko-export-'))
  try {
    const path = join(dir, 'library.sqlite')
    await store.copyInto(path)
    const copy = openNodeSqlite(path)
    try {
      trimLibraryCopy(copy)
    } finally {
      copy.close()
    }
    const chunks: Uint8Array[] = []
    await writeLibraryFile(new Uint8Array(readFileSync(path)), media, (chunk) => chunks.push(chunk))
    return new Uint8Array(Buffer.concat(chunks))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * A library file opened on Node: its log, read from its database on a file of its own (read-only),
 * and its files, read when asked.
 */
export async function openNodeLibraryFile(bytes: Uint8Array): Promise<{
  events: StoredEvent[]
  files: readonly string[]
  file(id: string): Promise<Uint8Array>
}> {
  const opened = await openLibraryFile({
    size: bytes.length,
    read: async (offset, length) => bytes.subarray(offset, offset + length),
  })
  const dir = mkdtempSync(join(tmpdir(), 'keiko-import-'))
  try {
    const path = join(dir, 'library.sqlite')
    writeFileSync(path, opened.database)
    const db = openNodeSqlite(path, { readOnly: true })
    try {
      const events: StoredEvent[] = []
      for await (const page of libraryFileEvents(db)) events.push(...page)
      return { events, files: opened.files, file: opened.file }
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
