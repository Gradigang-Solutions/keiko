import { holdsAnkiCollection, readZipDirectory } from '@keiko/anki'
import { blobSource } from '@keiko/anki/browser'
import { holdsLibrary } from '@keiko/store-sqlite'
import type { FileKind } from '@/shared/lib/device'

export async function fileKind(file: Blob): Promise<FileKind | null> {
  try {
    const entries = await readZipDirectory(blobSource(file))
    if (holdsLibrary(entries)) return 'library'
    return holdsAnkiCollection(entries) ? 'anki' : null
  } catch (error) {
    if (error instanceof DOMException) throw error
    return null
  }
}
