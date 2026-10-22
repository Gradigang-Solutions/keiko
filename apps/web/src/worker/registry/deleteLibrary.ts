import { opfsFiles } from '@keiko/store-sqlite/web'
import { libraryDatabases } from './libraryDatabases'
import type { Registry } from './openRegistry'

export async function deleteLibrary(registry: Registry, libraryId: string) {
  const pool = await opfsFiles()
  for (const path of pool.names()) {
    if (path.startsWith(`/library-${libraryId}-`) || path === `/library-${libraryId}.sqlite`) {
      pool.remove(path)
    }
  }
  const root = await navigator.storage.getDirectory()
  await root
    .removeEntry(libraryDatabases({ id: libraryId }).files, { recursive: true })
    .catch(() => {})
  await registry.removed(libraryId)
}
