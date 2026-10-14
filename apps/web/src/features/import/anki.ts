import type { AnkiService } from '@keiko/commands'
import { openAnkiPackage, type AnkiPackage } from '@keiko/anki'
import { blobSource, sqlJsOpener } from '@keiko/anki/browser'
// oxlint-disable-next-line import/default -- Vite's `?url` import: the file's address, made at build
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import type { DeviceFiles } from '@/lib/files'

const openSqlite = sqlJsOpener({ url: wasmUrl })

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
