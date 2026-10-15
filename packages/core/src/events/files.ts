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

/**
 * Small files go through the server in batches, each at most this large (server.md §5): an
 * import's hundreds of pictures take a few requests, not one each. Larger ones keep signed URLs.
 */
export const SMALL_FILE = 1024 * 1024
/** The largest file the server takes by default, in bytes (`FILES_MAX_SIZE`, server.md §5). */
export const FILE_MAX_SIZE = 200 * 1024 * 1024
/** A batch's files together, at most. */
export const BATCH_BYTES = 8 * 1024 * 1024
/** A batch's files, at most. */
export const BATCH_FILES = 100

export interface PackedFile {
  hash: string
  bytes: Uint8Array
}

/**
 * Files in one body, for a batch (server.md §5): the length of a header (4 bytes, big-endian), the
 * header (JSON, ASCII: each file's hash and size, in order), then the files' bytes, one after the
 * other.
 */
export function packFiles(files: readonly PackedFile[]): Uint8Array<ArrayBuffer> {
  const header = JSON.stringify(files.map((file) => ({ hash: file.hash, size: file.bytes.length })))
  let size = 4 + header.length
  for (const file of files) size += file.bytes.length
  const body = new Uint8Array(size)
  new DataView(body.buffer).setUint32(0, header.length)
  for (let i = 0; i < header.length; i++) body[4 + i] = header.charCodeAt(i)
  let at = 4 + header.length
  for (const file of files) {
    body.set(file.bytes, at)
    at += file.bytes.length
  }
  return body
}

const invalid = () => new Error('Not a batch of files')

/** The files of a body `packFiles` made; throws on one that isn't. */
export function unpackFiles(body: Uint8Array): PackedFile[] {
  if (body.length < 4) throw invalid()
  const length = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(0)
  if (4 + length > body.length) throw invalid()
  let header = ''
  for (let i = 0; i < length; i++) header += String.fromCharCode(body[4 + i]!)
  let entries: unknown
  try {
    entries = JSON.parse(header)
  } catch {
    throw invalid()
  }
  if (!Array.isArray(entries)) throw invalid()
  const files: PackedFile[] = []
  let at = 4 + length
  for (const entry of entries as { hash?: unknown; size?: unknown }[]) {
    const { hash, size } = entry ?? {}
    if (typeof hash !== 'string' || !Number.isSafeInteger(size) || (size as number) < 0)
      throw invalid()
    const end = at + (size as number)
    if (end > body.length) throw invalid()
    files.push({ hash, bytes: body.subarray(at, end) })
    at = end
  }
  if (at !== body.length) throw invalid()
  return files
}
