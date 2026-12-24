import { crc32, deflateRawSync } from 'node:zlib'

export interface ZipFile {
  name: string
  data: Uint8Array | string
  size?: number
  crc?: number
  packed?: number
}

export function zip(files: readonly ZipFile[]): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = []
  const directory: Buffer[] = []
  let at = 0
  for (const { name, data, size, crc, packed: claimed } of files) {
    const bytes = Buffer.from(data as string)
    const packed = deflateRawSync(bytes)
    const written = Buffer.from(name)
    const facts = Buffer.alloc(16)
    facts.writeUInt32LE(0, 0)
    facts.writeUInt32LE(crc ?? crc32(bytes), 4)
    facts.writeUInt32LE(claimed ?? packed.length, 8)
    facts.writeUInt32LE(size ?? bytes.length, 12)
    const lengths = Buffer.alloc(4)
    lengths.writeUInt16LE(written.length, 0)
    const local = Buffer.concat([
      Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 8, 0]),
      facts,
      lengths,
      written,
      packed,
    ])
    const end = Buffer.alloc(14)
    end.writeUInt32LE(at, 10)
    directory.push(
      Buffer.concat([
        Buffer.from([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 8, 0]),
        facts,
        lengths,
        end,
        written,
      ]),
    )
    parts.push(local)
    at += local.length
  }
  const listed = Buffer.concat(directory)
  const last = Buffer.alloc(22)
  last.writeUInt32LE(0x06054b50, 0)
  last.writeUInt16LE(files.length, 8)
  last.writeUInt16LE(files.length, 10)
  last.writeUInt32LE(listed.length, 12)
  last.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, listed, last]))
}
