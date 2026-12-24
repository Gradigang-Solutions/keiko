import { inflateSync, strFromU8 } from 'fflate'
import type { ByteSource } from './source.ts'

/** Read from the central directory, so gigabytes of media never sit in memory; zip64 included. */
export interface ZipEntry {
  name: string
  /** 0 stored, 8 deflated. */
  method: number
  compressedSize: number
  size: number
  localHeaderOffset: number
  crc: number
  encrypted: boolean
}

const EOCD = 0x06054b50
const ZIP64_LOCATOR = 0x07064b50
const ZIP64_EOCD = 0x06064b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
/** The end record and the longest comment it may carry. */
const EOCD_SEARCH = 22 + 0xffff

class ZipError extends Error {
  override name = 'ZipError'
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

function u64(data: DataView, offset: number): number {
  const value = data.getBigUint64(offset, true)
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipError('Zip offset out of range')
  return Number(value)
}

export async function readZipDirectory(source: ByteSource): Promise<Map<string, ZipEntry>> {
  return new Map((await readZipEntries(source)).map((entry) => [entry.name, entry]))
}

export async function readZipEntries(
  source: ByteSource,
  maxEntries = Infinity,
): Promise<ZipEntry[]> {
  const tailLength = Math.min(source.size, EOCD_SEARCH)
  const tailStart = source.size - tailLength
  const tail = await source.read(tailStart, tailLength)
  const tailView = view(tail)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ZipError('Not a zip archive')
  let count = tailView.getUint16(eocd + 10, true)
  let directorySize = tailView.getUint32(eocd + 12, true)
  let directoryOffset = tailView.getUint32(eocd + 16, true)
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    const locator = eocd - 20
    if (locator < 0 || tailView.getUint32(locator, true) !== ZIP64_LOCATOR) {
      throw new ZipError('Zip64 end record missing')
    }
    const record = view(await source.read(u64(tailView, locator + 8), 56))
    if (record.getUint32(0, true) !== ZIP64_EOCD) throw new ZipError('Zip64 end record missing')
    count = u64(record, 32)
    directorySize = u64(record, 40)
    directoryOffset = u64(record, 48)
  }

  if (count > maxEntries) throw new ZipError(`More than ${maxEntries} files in this zip`)
  if (directoryOffset + directorySize > source.size) throw new ZipError('Broken zip directory')
  const directory = await source.read(directoryOffset, directorySize)
  const data = view(directory)
  const entries: ZipEntry[] = []
  let at = 0
  for (let n = 0; n < count; n++) {
    if (data.getUint32(at, true) !== CENTRAL) throw new ZipError('Broken zip directory')
    const nameLength = data.getUint16(at + 28, true)
    const extraLength = data.getUint16(at + 30, true)
    const commentLength = data.getUint16(at + 32, true)
    const entry: ZipEntry = {
      name: strFromU8(directory.subarray(at + 46, at + 46 + nameLength)),
      method: data.getUint16(at + 10, true),
      compressedSize: data.getUint32(at + 20, true),
      size: data.getUint32(at + 24, true),
      localHeaderOffset: data.getUint32(at + 42, true),
      crc: data.getUint32(at + 16, true),
      encrypted: (data.getUint16(at + 8, true) & 1) === 1,
    }
    readZip64Extra(data, at + 46 + nameLength, extraLength, entry)
    entries.push(entry)
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** Sizes and offset too large for 32 bits are in the zip64 extra field, in this order. */
function readZip64Extra(data: DataView, start: number, length: number, entry: ZipEntry) {
  for (let at = start; at + 4 <= start + length;) {
    const id = data.getUint16(at, true)
    const size = data.getUint16(at + 2, true)
    if (id === 0x0001) {
      let field = at + 4
      for (const key of ['size', 'compressedSize', 'localHeaderOffset'] as const) {
        if (entry[key] === 0xffffffff) {
          entry[key] = u64(data, field)
          field += 8
        }
      }
    }
    at += 4 + size
  }
}

export async function readZipCompressed(source: ByteSource, entry: ZipEntry): Promise<Uint8Array> {
  const header = view(await source.read(entry.localHeaderOffset, 30))
  if (header.getUint32(0, true) !== LOCAL) throw new ZipError(`Broken zip entry ${entry.name}`)
  const start =
    entry.localHeaderOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  if (start + entry.compressedSize > source.size)
    throw new ZipError(`Broken zip entry ${entry.name}`)
  return source.read(start, entry.compressedSize)
}

export async function readZipEntry(source: ByteSource, entry: ZipEntry): Promise<Uint8Array> {
  const compressed = await readZipCompressed(source, entry)
  if (entry.method === 0) return compressed
  if (entry.method === 8) return inflateSync(compressed, { out: new Uint8Array(entry.size) })
  throw new ZipError(`Unsupported zip compression ${entry.method} in ${entry.name}`)
}
