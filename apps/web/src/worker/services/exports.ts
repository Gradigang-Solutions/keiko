import type { ExportedFile, ExportService } from '@keiko/commands'
import { writeAnkiPackage } from '@keiko/anki'
import { sqliteWasmCreator } from '@keiko/anki/browser'
import { loadSqliteWasm } from '@keiko/store-sqlite/web'
import { inParallel } from '@/shared/lib/inParallel'
import type { DeviceFiles } from '../files/deviceFiles'

const PARALLEL_READS = 4

const createSqlite = sqliteWasmCreator(loadSqliteWasm)

export type WebExports = ExportService & {
  take(blobId: string): Blob | undefined
  keep(blob: Blob, name: string, type: string): ExportedFile
}

// Each export is kept in memory until the page takes it, so it never touches the library's files
// (even one with a library file's bytes).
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
      const found = await inParallel(media, PARALLEL_READS, async ({ name: fileName, blobId }) => {
        const file = await files.get(blobId)
        // A file this device can't get (offline, never synced) is left out, not the export.
        return file ? [{ name: fileName, data: new Uint8Array(await file.arrayBuffer()) }] : []
      })
      const bytes = await writeAnkiPackage({ ...data, media: found.flat() }, createSqlite)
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
