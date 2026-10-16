import type { LibraryFileService } from '@keiko/commands'
import { filesOf, type StoredEvent } from '@keiko/core'
import {
  LibraryFileError,
  libraryFileEvents,
  openLibraryFile,
  trimLibraryCopy,
  writeLibraryFile,
  type SqliteStore,
} from '@keiko/store-sqlite'
import { openOpfsSqlite, opfsFiles } from '@keiko/store-sqlite/web'
import { blobSource } from '@keiko/anki/browser'
import type { WebExports } from './anki'
import type { DeviceFiles } from './files'

/**
 * Library files in the browser (storage.md §11), in the worker: the library's database copied
 * into a file of the pool (`VACUUM INTO`), trimmed of this device's data, then zipped with the
 * files its log refers to; read back the other way, on a file of the pool of its own.
 */
export function libraryFileService(
  store: SqliteStore,
  files: DeviceFiles,
  exports: WebExports,
): LibraryFileService & {
  /** Holds a file the user picked, in memory (never in the library's files), until it's opened. */
  pick(file: Blob): string
  /** Lets go of a picked file (the user cancelled). */
  drop(id: string): void
} {
  const picked = new Map<string, Blob>()
  return {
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
        const ids = media ? [...new Set((await store.events()).flatMap(filesOf))] : []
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
      let events: StoredEvent[]
      try {
        try {
          await pool.write(path, opened.database)
        } catch {
          throw new LibraryFileError('This file isn’t a Keiko library, or it’s damaged')
        }
        const db = await openOpfsSqlite(path, { plain: true })
        try {
          events = []
          for await (const page of libraryFileEvents(db)) events.push(...page)
        } finally {
          db.close()
        }
      } finally {
        pool.remove(path)
      }
      return {
        events,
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
