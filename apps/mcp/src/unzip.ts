import { crc32, inflateRaw } from 'node:zlib'
import { promisify } from 'node:util'
import { readZipCompressed, readZipEntries, type ByteSource, type ZipEntry } from '@keiko/anki'
import {
  imageProblem,
  MAX_BATCH_BYTES,
  MAX_IMAGE_BYTES,
  nameProblem,
  sentImage,
  type ImageSource,
  type LoadedImages,
} from './images.ts'

const MAX_FILES = 20_000
export const MAX_NOTES_BYTES = 32 * 1024 * 1024
const NOTES = 'notes.json'

const inflate = promisify(inflateRaw)

export class UploadError extends Error {}

const broken = () => new UploadError('This zip is broken or cut short: make it again')

const ignored = (name: string) =>
  name.endsWith('/') ||
  name.startsWith('__MACOSX/') ||
  /(?:^|\/)(?:\.DS_Store|\._[^/]*)$/.test(name)

async function read(source: ByteSource, entry: ZipEntry): Promise<Uint8Array> {
  try {
    const packed = await readZipCompressed(source, entry)
    const bytes =
      entry.method === 0
        ? packed
        : entry.method === 8
          ? new Uint8Array(await inflate(packed, { maxOutputLength: Math.max(entry.size, 1) }))
          : null
    if (bytes?.length === entry.size && crc32(bytes) === entry.crc) return bytes
  } catch {
    throw broken()
  }
  throw broken()
}

async function entriesOf(source: ByteSource): Promise<ZipEntry[]> {
  let all: ZipEntry[]
  try {
    all = await readZipEntries(source, MAX_FILES)
  } catch {
    throw broken()
  }
  const entries = all.filter(({ name }) => !ignored(name))
  const names = new Set<string>()
  let total = 0
  let packed = 0
  for (const { name, size, compressedSize, encrypted } of entries) {
    if (encrypted) throw new UploadError('This zip has a password: make it without')
    if (/^\/|\\|(?:^|\/)\.\.?(?:\/|$)/.test(name))
      throw new UploadError(`${name}: a zip's files stay in its own folders`)
    if (names.has(name)) throw new UploadError(`${name} is in this zip twice`)
    names.add(name)
    total += size
    packed += compressedSize
    if (packed > source.size || compressedSize > size + size / 100 + 1024) throw broken()
  }
  if (total > MAX_BATCH_BYTES)
    throw new UploadError(
      `This zip unpacks to ${Math.ceil(total / 1024 ** 2)} MB, past the ${MAX_BATCH_BYTES / 1024 ** 2} MB one upload can hold: split it`,
    )
  return entries
}

export async function openNotesZip(
  source: ByteSource,
): Promise<{ notes: Uint8Array; images: ImageSource }> {
  const entries = await entriesOf(source)
  const notes = entries
    .filter(({ name }) => name === NOTES || name.endsWith(`/${NOTES}`))
    .toSorted((a, b) => a.name.split('/').length - b.name.split('/').length)[0]
  if (!notes) throw new UploadError(`This zip has no ${NOTES}`)
  if (notes.size > MAX_NOTES_BYTES)
    throw new UploadError(`${NOTES} is past ${MAX_NOTES_BYTES / 1024 ** 2} MB: split the notes`)
  const images = new Map<string, ZipEntry>()
  const clashes = new Map<string, string>()
  for (const entry of entries) {
    if (entry === notes) continue
    const name = entry.name.split('/').at(-1)!.normalize('NFC')
    const other = images.get(name)
    if (!other) images.set(name, entry)
    else if (other.crc !== entry.crc || other.size !== entry.size)
      clashes.set(name, `has the name of ${other.name}`)
  }
  return {
    notes: await read(source, notes),
    images: {
      names: [...images.keys()],
      problems: [],
      sent: [...images].map(([name, { crc, size }]) => [name, crc, size]),
      async load(used) {
        const loaded: LoadedImages = { images: [], problems: [] }
        for (const [name, entry] of images) {
          if (!used.has(name)) continue
          const named = nameProblem(name) ?? clashes.get(name)
          const bytes = named || entry.size > MAX_IMAGE_BYTES ? null : await read(source, entry)
          const problem =
            named ??
            (bytes ? imageProblem(name, bytes) : `is larger than ${MAX_IMAGE_BYTES / 1024 ** 2} MB`)
          if (problem) loaded.problems.push(`${entry.name}: ${problem}`)
          else
            loaded.images.push({
              ...sentImage(name, bytes!),
              bytes: () => read(source, entry),
            })
        }
        return loaded
      },
    },
  }
}
