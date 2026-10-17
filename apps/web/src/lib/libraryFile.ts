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
import type { WebExports } from './anki'
import type { DeviceFiles } from './files'
import { libraryDatabases, type Library } from './libraries'

/** How many earlier versions of the library this device keeps, the newest. */
const KEPT_VERSIONS = 3
/** Where the earlier versions are listed, in the library's meta. */
const VERSIONS = 'deviceBackups'

/** The earlier versions as listed; one listed by its id alone was kept before reasons were. */
async function listed(store: SqliteStore): Promise<LibraryVersion[]> {
  const kept = ((await store.meta(VERSIONS)) as (string | LibraryVersion)[] | undefined) ?? []
  return kept.map((entry) =>
    typeof entry === 'string' ? { id: entry, at: Number(entry), reason: null } : entry,
  )
}

/** Reads the synced rows of a library database in the pool (a copy of it, or a library file's). */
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

/**
 * Library files in the browser (storage.md §7), in the worker: the library's database copied
 * into a file of the pool (`VACUUM INTO`), trimmed to its synced rows, then zipped with the files
 * they refer to; read back the other way, on a file of the pool of its own. And the earlier
 * versions of the library this device keeps: a copy of it made before it's replaced, the last few.
 */
export function libraryFileService(
  store: SqliteStore,
  files: DeviceFiles,
  exports: WebExports,
  library: Pick<Library, 'id'>,
): LibraryFileService & {
  /** Holds a file the user picked, in memory (never in the library's files), until it's opened. */
  pick(file: Blob): string
  /** Lets go of a picked file (the user cancelled). */
  drop(id: string): void
  /** Keeps a copy of the library before it's replaced, an earlier version; returns its id. */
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
        const ids = media ? await filesOfLibrary(store) : []
        const parts: Uint8Array[] = []
        await writeLibraryFile(
          database,
          (async function* () {
            // Only the files this device holds (never one fetched for it): what the export holds
            // doesn't depend on a connection.
            for (const id of ids) {
              if (!(await files.blobs.has(id))) continue
              const file = await files.get(id)
              if (file) yield { id, data: new Uint8Array(await file.arrayBuffer()) }
            }
          })(),
          (chunk) => parts.push(chunk),
        )
        return exports.keep(new Blob(parts as BlobPart[]), name, 'application/zip')
      } finally {
        pool.remove(path)
      }
    },

    async open(blobId) {
      // Kept until the page lets go of it (an import done, or cancelled): a retry reads it again.
      const file = picked.get(blobId)
      if (!file)
        throw new LibraryFileError('The library file isn’t on this device anymore: pick it again')
      const opened = await openLibraryFile(blobSource(file))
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
          // Each read once and stored by its hash, which must be its name: a damaged one stops it
          // (the files kept before it are whole, and nothing refers to them).
          for (const id of opened.files) {
            if ((await files.putBytes((await opened.file(id)) as Uint8Array<ArrayBuffer>)) !== id) {
              throw new LibraryFileError('A file in this library is damaged')
            }
          }
        },
      }
    },
  }
}
