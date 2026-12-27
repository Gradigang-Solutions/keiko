import type { LibraryFileService, LibraryVersion, ReplaceReason } from '@keiko/commands'
import { filesOfLibrary, type JsonValue, type SyncRow } from '@keiko/core'
import {
  LibraryFileError,
  libraryFileRows,
  openLibraryFile,
  trimLibraryCopy,
  writeLibraryFile,
  type SqliteStore,
} from '@keiko/store-sqlite'
import { openOpfsSqlite, opfsFiles } from '@keiko/store-sqlite/web'
import { blobSource } from '@keiko/anki/browser'
import type { Library } from '@/shared/lib/account/library'
import type { DeviceFiles } from '../files/deviceFiles'
import { libraryDatabases } from '../registry/libraryDatabases'
import type { WebExports } from './exports'

const KEPT_VERSIONS = 3
const VERSIONS = 'deviceBackups'
const BATCH_BYTES = 8 * 1024 * 1024

// A string entry is a version kept before reasons were.
async function listed(store: SqliteStore): Promise<LibraryVersion[]> {
  const kept = ((await store.meta(VERSIONS)) as (string | LibraryVersion)[] | undefined) ?? []
  return kept.map((entry) =>
    typeof entry === 'string' ? { id: entry, at: Number(entry), reason: null } : entry,
  )
}

async function rowsOf(path: string): Promise<SyncRow[]> {
  const db = await openOpfsSqlite(path, { plain: true })
  try {
    const rows: SyncRow[] = []
    for await (const page of libraryFileRows(db)) rows.push(...page)
    return rows
  } finally {
    db.close()
  }
}

function blobParts() {
  const blobs: Blob[] = []
  let chunks: BlobPart[] = []
  let size = 0
  const toBlob = () => {
    blobs.push(new Blob(chunks))
    chunks = []
    size = 0
  }
  return {
    add(chunk: Uint8Array) {
      chunks.push(chunk as Uint8Array<ArrayBuffer>)
      size += chunk.length
      if (size >= BATCH_BYTES) toBlob()
    },
    whole() {
      toBlob()
      return new Blob(blobs)
    },
  }
}

export function libraryFileService(
  store: SqliteStore,
  files: DeviceFiles,
  exports: WebExports,
  library: Pick<Library, 'id'>,
): LibraryFileService & {
  pick(file: Blob): string
  drop(id: string): void
  keepVersion(reason: ReplaceReason): Promise<string>
} {
  const picked = new Map<string, Blob>()
  const pathOf = (versionId: string) => libraryDatabases(library).backup(versionId)
  return {
    async keepVersion(reason) {
      const at = Date.now()
      const id = String(at)
      const pool = await opfsFiles()
      await pool.reserve(1)
      await store.copyInto(pathOf(id))
      const kept = [...(await listed(store)), { id, at, reason }]
      for (const old of kept.splice(0, Math.max(0, kept.length - KEPT_VERSIONS))) {
        pool.remove(pathOf(old.id))
      }
      await store.setMeta(VERSIONS, kept as unknown as JsonValue)
      return id
    },
    async versions() {
      return (await listed(store)).toReversed()
    },
    async openVersion(versionId) {
      if (!(await listed(store)).some((version) => version.id === versionId)) {
        throw new LibraryFileError('That earlier version isn’t on this device anymore')
      }
      return { rows: await rowsOf(pathOf(versionId)) }
    },
    pick(file) {
      const id = crypto.randomUUID()
      picked.set(id, file)
      return id
    },
    drop(id) {
      picked.delete(id)
    },
    async write({ media, name }) {
      const pool = await opfsFiles()
      const path = `/library-copy-${crypto.randomUUID()}.sqlite`
      await pool.reserve(2)
      try {
        await store.copyInto(path)
        const copy = await openOpfsSqlite(path, { plain: true })
        try {
          trimLibraryCopy(copy)
        } finally {
          copy.close()
        }
        const database = pool.read(path)
        const ids = media ? await filesOfLibrary(store, Date.now()) : []
        const parts = blobParts()
        await writeLibraryFile(
          database,
          (async function* () {
            // Only the files this device holds: what the export holds doesn't depend on a connection.
            for (const id of ids) {
              // react-doctor-disable-next-line react-doctor/async-await-in-loop -- the zip takes one file at a time
              if (!(await files.blobs.has(id))) continue
              const file = await files.get(id)
              if (file) yield { id, data: new Uint8Array(await file.arrayBuffer()) }
            }
          })(),
          parts.add,
        )
        return exports.keep(parts.whole(), name, 'application/zip')
      } finally {
        pool.remove(path)
      }
    },

    async open(blobId) {
      // Kept until the page lets go of it: a retry reads it again.
      const file = picked.get(blobId)
      if (!file)
        throw new LibraryFileError('The library file isn’t on this device anymore: pick it again')
      const opened = await openLibraryFile(blobSource(file))
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- a file that isn’t a library fails first
      const pool = await opfsFiles()
      const path = `/library-import-${crypto.randomUUID()}.sqlite`
      await pool.reserve(2)
      let rows: SyncRow[]
      try {
        try {
          await pool.write(path, opened.database)
        } catch {
          throw new LibraryFileError('This file isn’t a Keiko library, or it’s damaged')
        }
        rows = await rowsOf(path)
      } finally {
        pool.remove(path)
      }
      return {
        rows,
        async keepFiles() {
          let batch: { id: string; bytes: Uint8Array<ArrayBuffer> }[] = []
          let size = 0
          // Stored by its hash, which must be its name: a damaged one stops it (nothing refers to the
          // files kept by then).
          const keepBatch = async () => {
            const hashes = await files.putMany(batch.map(({ bytes }) => bytes))
            if (batch.some(({ id }, i) => hashes[i] !== id)) {
              throw new LibraryFileError('A file in this library is damaged')
            }
            batch = []
            size = 0
          }
          for (const id of opened.files) {
            // react-doctor-disable-next-line react-doctor/async-await-in-loop -- only one batch is in memory
            const bytes = (await opened.file(id)) as Uint8Array<ArrayBuffer>
            batch.push({ id, bytes })
            size += bytes.length
            if (size >= BATCH_BYTES) await keepBatch()
          }
          await keepBatch()
        },
      }
    },
  }
}
