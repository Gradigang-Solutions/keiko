import { upcastEvent, type StoredEvent } from './catalog.ts'

/** A file's id: the SHA-256 of its bytes, in lowercase hex (content-addressed, server.md §5). */
export const isFileHash = (blobId: string) => /^[0-9a-f]{64}$/.test(blobId)

/**
 * The files an event needs on the server, uploaded before it's pushed (server.md §5): media and
 * material other devices show. An import's package isn't among them: it stays on the device that
 * runs the import. An event this app can't read needs none (validation refuses it anyway).
 */
export function filesOf(event: StoredEvent): string[] {
  let valid
  try {
    valid = upcastEvent(event)
  } catch {
    return []
  }
  switch (valid.type) {
    case 'MediaAdded':
      return [valid.data.media.blobId]
    case 'MaterialAdded':
    case 'MaterialRestored':
      return valid.data.material.blobId === null ? [] : [valid.data.material.blobId]
    default:
      return []
  }
}
