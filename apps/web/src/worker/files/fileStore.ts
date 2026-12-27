import { SMALL_FILE } from '@keiko/core'
import type { SqliteDriver } from '@keiko/store-sqlite'
import { fileStoreUpkeep, listStoredBefore } from './fileStoreUpkeep'

export interface FileStore {
  get(hash: string): Promise<Blob | undefined>
  bytes(hash: string): Promise<Uint8Array | undefined>
  has(hash: string): Promise<boolean>
  // Read at once: checking thousands one by one costs a phone seconds.
  ids(): Promise<Set<string>>
  putMany(files: readonly { hash: string; bytes: Uint8Array }[]): Promise<void>
  keepOnly(keep: ReadonlySet<string>): Promise<number>
  forget(ids: readonly string[]): Promise<number>
}

type SyncAccessHandle = {
  truncate(size: number): void
  write(buffer: Uint8Array): number
  flush(): void
  close(): void
}

export async function hashOf(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Small files keep their bytes in their row (one flush per batch, not a file each to open, flush
// and close); larger ones are OPFS files, listed once flushed so a half-written one has no row.
export async function openFileStore(directory: string, db: SqliteDriver): Promise<FileStore> {
  const root = await navigator.storage.getDirectory()
  const dir = await root.getDirectoryHandle(directory, { create: true })
  // Bytes are on disk before the rows naming them commit.
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA cache_size = -2048')
  // Space is given back a few pages at a time (`reclaim`), never in one VACUUM.
  db.exec('PRAGMA auto_vacuum = INCREMENTAL')
  db.exec(
    'CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, size INTEGER NOT NULL, bytes BLOB) WITHOUT ROWID',
  )
  // The table's own tree holds small files' bytes: reading every id from it reads most of the database.
  db.exec('CREATE INDEX IF NOT EXISTS files_ids ON files (id)')
  const list = (hash: string, size: number, bytes: Uint8Array | null) =>
    db
      .prepare('INSERT OR IGNORE INTO files (id, size, bytes) VALUES (?, ?, ?)')
      .run(hash, size, bytes)
  await listStoredBefore(db, dir, list)
  const row = (hash: string) => db.prepare('SELECT bytes FROM files WHERE id = ?').get(hash)
  const allIds = () =>
    new Set(
      db
        .prepare('SELECT id FROM files INDEXED BY files_ids')
        .all()
        .map((file) => file['id'] as string),
    )
  const listed = (hash: string) =>
    db.prepare('SELECT 1 AS found FROM files WHERE id = ?').get(hash) !== undefined
  async function read(hash: string): Promise<Uint8Array | Blob | undefined> {
    const found = row(hash)
    if (!found) return undefined
    const bytes = found['bytes']
    if (bytes instanceof Uint8Array) return bytes
    try {
      return await (await dir.getFileHandle(hash)).getFile()
    } catch {
      return undefined
    }
  }
  async function putLarge(hash: string, bytes: Uint8Array) {
    const handle = await dir.getFileHandle(hash, { create: true })
    const access = await (
      handle as FileSystemFileHandle & { createSyncAccessHandle(): Promise<SyncAccessHandle> }
    ).createSyncAccessHandle()
    try {
      access.truncate(0)
      access.write(bytes)
      access.flush()
    } finally {
      access.close()
    }
    // Listed once whole: a row always means the file is there.
    list(hash, bytes.length, null)
  }
  const { forget, reclaim } = fileStoreUpkeep(db, dir)
  // A clean-up gives way between its steps; an import mustn't store files in the middle of one.
  let writing: Promise<unknown> = Promise.resolve()
  function inTurn<T>(write: () => Promise<T>): Promise<T> {
    const next = writing.then(write)
    writing = next.catch(() => undefined)
    return next
  }
  return {
    async get(hash) {
      const found = await read(hash)
      return found instanceof Uint8Array ? new Blob([found as BlobPart]) : found
    },
    async bytes(hash) {
      const found = await read(hash)
      return found instanceof Blob ? new Uint8Array(await found.arrayBuffer()) : found
    },
    async has(hash) {
      return listed(hash)
    },
    async ids() {
      return allIds()
    },
    putMany: (files) =>
      inTurn(async () => {
        const fresh = files.filter(({ hash }) => !listed(hash))
        const small = fresh.filter(({ bytes }) => bytes.length <= SMALL_FILE)
        if (small.length > 0) {
          db.exec('BEGIN IMMEDIATE')
          try {
            for (const { hash, bytes } of small) list(hash, bytes.length, bytes)
            db.exec('COMMIT')
          } catch (error) {
            db.exec('ROLLBACK')
            throw error
          }
        }
        for (const { hash, bytes } of fresh)
          // react-doctor-disable-next-line react-doctor/async-await-in-loop -- each file is written before the next is opened
          if (bytes.length > SMALL_FILE) await putLarge(hash, bytes)
      }),
    keepOnly: (keep) =>
      inTurn(async () => {
        const gone = await forget([...allIds()].filter((id) => !keep.has(id)))
        if (gone > 0) await reclaim()
        return gone
      }),
    forget: (ids) => inTurn(() => forget(ids)),
  }
}
