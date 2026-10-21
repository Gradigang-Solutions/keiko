import type { Store, SyncedKey } from './store.ts'
import type { Row, TableName } from './tables.ts'

/** A file's id: the SHA-256 of its bytes, in lowercase hex (content-addressed, server.md §5). */
export const isFileHash = (blobId: string) => /^[0-9a-f]{64}$/.test(blobId)

/** The longest name a media file takes (`media.add`). */
export const MEDIA_NAME_MAX = 200

/**
 * A media file's name, as a field names it: no spaces or characters that end a reference
 * (`![](…)`, `[sound:…]`, `src="…"`), no folders.
 */
export const MEDIA_NAME = /^[^\s/\\[\]()<>"'`]+$/

/**
 * A file's name made one a field can name (`MEDIA_NAME`): what would end the reference becomes a
 * dash, its end kept within `MEDIA_NAME_MAX`; `pasted.<ext>` (from its type) when nothing's left.
 */
export function mediaNameOf(fileName: string, type: string): string {
  const extension = type.split('/')[1]?.split(/[+;]/)[0] ?? 'bin'
  const name = fileName.replace(/[\s/\\[\]()<>"'`]+/g, '-').slice(-MEDIA_NAME_MAX)
  return name && name !== '-' ? name : `pasted.${extension}`
}

/** Where an account's picture is served, under the API (server.md §5): it names its file. */
export const picturePath = (userId: string, hash: string) => `/pictures/${userId}/${hash}`

/**
 * The file an account's picture address names (`picturePath`, wherever the API is), when it's
 * one of the server's; with `userId`, only when it's that account's.
 */
export function pictureFileOf(image: string | null | undefined, userId?: string): string | null {
  const match = image?.match(/\/pictures\/([^/]+)\/([0-9a-f]{64})$/)
  if (!match || (userId !== undefined && match[1] !== userId)) return null
  return match[2]!
}

/** The tables whose rows refer to files (`filesOf`): what the server reads to keep them. */
export const fileTables = ['media', 'materials'] as const satisfies readonly TableName[]

/**
 * The files a row needs on the server, uploaded before it's pushed (server.md §5): media and
 * material other devices show (`fileTables`). An import's package isn't among them: it stays on the device that
 * runs the import. A removed row needs none.
 */
export function filesOf(table: TableName, row: Row<TableName> | null): string[] {
  if (!row || (row as { deleted?: boolean }).deleted) return []
  if (table === 'media') return [(row as Row<'media'>).blobId]
  if (table === 'materials') {
    const { blobId } = row as Row<'materials'>
    return blobId === null ? [] : [blobId]
  }
  return []
}

/** Every file the library's rows refer to, each once (a library file's media). */
export async function filesOfLibrary(store: Pick<Store, 'syncedRows'>): Promise<string[]> {
  const ids = new Set<string>()
  let after: SyncedKey | undefined
  for (;;) {
    const page = await store.syncedRows({ ...(after ? { after } : {}), maxBytes: 1 << 20 })
    for (const row of page) for (const id of filesOf(row.table, row.row)) ids.add(id)
    const last = page.at(-1)
    if (!last) return [...ids]
    after = { table: last.table, id: last.id }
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
