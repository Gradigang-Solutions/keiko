import type { Store, SyncedKey } from './store.ts'
import { mediaInUse, mediaReferences } from './domain/media.ts'
import type { Row, TableName } from './tables.ts'

export const isFileHash = (blobId: string) => /^[0-9a-f]{64}$/.test(blobId)

export const MEDIA_NAME_MAX = 200

export const MEDIA_NAME = /^[^\s/\\[\]()<>"'`]+$/

export function mediaNameOf(fileName: string, type: string): string {
  const extension = type.split('/')[1]?.split(/[+;]/)[0] ?? 'bin'
  const name = fileName.replace(/[\s/\\[\]()<>"'`]+/g, '-').slice(-MEDIA_NAME_MAX)
  return name && name !== '-' ? name : `pasted.${extension}`
}

export const picturePath = (userId: string, hash: string) => `/pictures/${userId}/${hash}`

export function pictureFileOf(image: string | null | undefined, userId?: string): string | null {
  const match = image?.match(/\/pictures\/([^/]+)\/([0-9a-f]{64})$/)
  if (!match || (userId !== undefined && match[1] !== userId)) return null
  return match[2]!
}

export const fileTables = [
  'media',
  'materials',
  'proposals',
] as const satisfies readonly TableName[]

// Uploaded before the row is pushed. An import's package stays on its device.
export function filesOf(table: TableName, row: Row<TableName> | null): string[] {
  if (!row || (row as { deleted?: boolean }).deleted) return []
  if (table === 'media') return [(row as Row<'media'>).blobId]
  if (table === 'materials') {
    const { blobId } = row as Row<'materials'>
    return blobId === null ? [] : [blobId]
  }
  return []
}

export const CLOSED_FILES_MS = 30 * 24 * 60 * 60 * 1000

export function proposalFiles(
  proposal: Row<'proposals'>,
  now: number,
): { name: string; hash: string; size: number }[] {
  if (proposal.closedAt !== null && proposal.closedAt + CLOSED_FILES_MS < now) return []
  return proposal.items.flatMap(
    ({ params }) =>
      (params as { files?: { name: string; hash: string; size: number }[] } | null)?.files ?? [],
  )
}

// A proposal's are the server's own: kept with the library, never sent with its row.
export function keptFiles(table: TableName, row: Row<TableName> | null, now: number): string[] {
  return table === 'proposals' && row
    ? proposalFiles(row as Row<'proposals'>, now).map((file) => file.hash)
    : filesOf(table, row)
}

export async function filesOfLibrary(
  store: Pick<Store, 'syncedRows'>,
  now: number,
): Promise<string[]> {
  const ids = new Set<string>()
  let after: SyncedKey | undefined
  for (;;) {
    const page = await store.syncedRows({ ...(after ? { after } : {}), maxBytes: 1 << 20 })
    for (const row of page) for (const id of keptFiles(row.table, row.row, now)) ids.add(id)
    const last = page.at(-1)
    if (!last) return [...ids]
    after = { table: last.table, id: last.id }
  }
}

// Batched so an import's hundreds of pictures take a few requests, not one each.
export const SMALL_FILE = 1024 * 1024
export const FILE_MAX_SIZE = 200 * 1024 * 1024
export const BATCH_BYTES = 8 * 1024 * 1024
export const BATCH_FILES = 100

export interface PackedFile {
  hash: string
  bytes: Uint8Array
}

// Header length (4 bytes, big-endian), the JSON header (each file's hash and size), then the
// bytes in order.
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

export function filesInUse(
  rows: {
    cards: readonly Row<'cards'>[]
    notes: readonly Row<'notes'>[]
    noteTypes: readonly Row<'noteTypes'>[]
    media: readonly Row<'media'>[]
    materials: readonly Row<'materials'>[]
    proposals: readonly Row<'proposals'>[]
  },
  now: number,
): Set<string> {
  const withCards = new Set(rows.cards.filter((card) => !card.deleted).map((card) => card.noteId))
  const named = new Set<string>()
  for (const note of rows.notes) {
    if (note.deleted || !withCards.has(note.id)) continue
    for (const name of mediaReferences(null, note.fields)) named.add(name)
  }
  for (const type of rows.noteTypes) {
    if (type.deleted) continue
    for (const name of mediaReferences(type, {})) named.add(name)
  }
  const files = new Set<string>()
  for (const file of rows.media) {
    if (!file.deleted && mediaInUse(file.name, named)) files.add(file.blobId)
  }
  for (const material of rows.materials)
    for (const id of filesOf('materials', material)) files.add(id)
  for (const proposal of rows.proposals)
    for (const { hash } of proposalFiles(proposal, now)) files.add(hash)
  return files
}
