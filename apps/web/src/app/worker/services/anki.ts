import type { AnkiService } from '@keiko/commands'
import { openAnkiPackage, type AnkiPackage } from '@keiko/anki'
import { blobSource, sqliteWasmOpener } from '@keiko/anki/browser'
import { loadSqliteWasm } from '@keiko/store-sqlite/web'
import type { DeviceFiles } from '../files/deviceFiles'

// The worker's one SQLite module, which its stores use too.
const openSqlite = sqliteWasmOpener(loadSqliteWasm)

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
    // Their own buffers (read from the package): stored as they are, not copied.
    storeMedia: (media) => files.putMany(media as Uint8Array<ArrayBuffer>[]),
    async release(blobId) {
      const pkg = opened.get(blobId)
      opened.delete(blobId)
      if (pkg) await (await pkg).close()
    },
  }
}
