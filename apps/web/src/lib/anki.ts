import type { AnkiService, ExportedFile, ExportService } from '@keiko/commands'
import { openAnkiPackage, writeAnkiPackage, type AnkiPackage } from '@keiko/anki'
import { blobSource, sqlJsCreator, sqlJsOpener } from '@keiko/anki/browser'
// oxlint-disable-next-line import/default -- Vite's `?url` import: the file's address, made at build
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import type { DeviceFiles } from './files'

const openSqlite = sqlJsOpener({ url: wasmUrl })
const createSqlite = sqlJsCreator({ url: wasmUrl })

/**
 * Anki packages in the browser (import.md): read from the device's files, where the package
 * stays (it's never uploaded); media go there too, and reach the server with the events that
 * add them. A package stays open while its import runs, and closes when the import releases it.
 */
export function ankiService(files: DeviceFiles): AnkiService {
  const opened = new Map<string, Promise<AnkiPackage>>()
  return {
    open(blobId) {
      let pkg = opened.get(blobId)
      if (!pkg) {
        pkg = (async () => {
          const file = await files.get(blobId)
          if (!file) throw new Error('The package isn’t on this device')
          return openAnkiPackage(blobSource(file), openSqlite)
        })()
        pkg.catch(() => opened.delete(blobId))
        opened.set(blobId, pkg)
      }
      return pkg
    },
    storeMedia: (data) => files.put(new Blob([new Uint8Array(data)])),
    async release(blobId) {
      const pkg = opened.get(blobId)
      opened.delete(blobId)
      if (pkg) await (await pkg).close()
    },
  }
}

/** Exports made in the browser, kept until handed over (`take`): never in the library's files. */
export type WebExports = ExportService & {
  take(blobId: string): Blob | undefined
  /** Keeps a file another service made (a library file) as an export. */
  keep(blob: Blob, name: string, type: string): ExportedFile
}

/**
 * Exports in the browser: an Anki package written with sql.js, its media read from the device's
 * files. Each is kept in memory under an id of its own until the page takes it as a download, so
 * an export never touches the library's files (one with the same bytes as a library file
 * included).
 */
export function exportService(files: DeviceFiles): WebExports {
  const made = new Map<string, Blob>()
  const keepBlob = (blob: Blob, name: string, type: string) => {
    const blobId = crypto.randomUUID()
    made.set(blobId, blob)
    return { blobId, name, type, size: blob.size }
  }
  const keep = (bytes: Uint8Array | string, name: string, type: string) =>
    keepBlob(
      new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], { type }),
      name,
      type,
    )
  return {
    async ankiPackage(data, media, name) {
      const found = []
      for (const { name: fileName, blobId } of media) {
        const file = await files.get(blobId)
        // A file this device can't get (offline, never synced) is left out, not the export.
        if (file) found.push({ name: fileName, data: new Uint8Array(await file.arrayBuffer()) })
      }
      const bytes = await writeAnkiPackage({ ...data, media: found }, createSqlite)
      return keep(bytes, name, 'application/octet-stream')
    },
    async text(content, name, type) {
      return keep(content, name, type)
    },
    keep: keepBlob,
    take(blobId) {
      const blob = made.get(blobId)
      made.delete(blobId)
      return blob
    },
  }
}
