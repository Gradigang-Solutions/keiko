import type { ImageSizes } from '@keiko/commands'

type Size = [width: number, height: number]

const USERS = 50
const IMAGES = 5000
const SVG_HEAD = 4096
const AVIF_HEAD = 4096

function jpegSize(view: DataView): Size | null {
  let at = 2
  while (at + 9 <= view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null
    const marker = view.getUint8(at + 1)
    if (marker === 0xff) {
      at++
      continue
    }
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (frame) return [view.getUint16(at + 7), view.getUint16(at + 5)]
    at += 2 + view.getUint16(at + 2)
  }
  return null
}

function webpSize(view: DataView, kind: string): Size | null {
  const uint24 = (at: number) => view.getUint16(at, true) | (view.getUint8(at + 2) << 16)
  if (kind === 'VP8X') return [uint24(24) + 1, uint24(27) + 1]
  if (kind === 'VP8 ') return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
  if (kind !== 'VP8L') return null
  const bits = view.getUint32(21, true)
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
}

function svgSize(text: string): Size | null {
  const box = /\bviewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(
    text,
  )
  return box ? [Number(box[1]), Number(box[2])] : null
}

function read(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (from: number, to: number) =>
    Buffer.from(bytes.subarray(from, to)).toString('latin1')
  if (text(1, 4) === 'PNG') return [view.getUint32(16), view.getUint32(20)]
  if (text(0, 2) === '\xff\xd8') return jpegSize(view)
  if (text(0, 3) === 'GIF') return [view.getUint16(6, true), view.getUint16(8, true)]
  if (text(8, 12) === 'WEBP') return webpSize(view, text(12, 16))
  if (text(4, 8) === 'ftyp') {
    const at = text(0, AVIF_HEAD).indexOf('ispe')
    return at < 0 ? null : [view.getUint32(at + 8), view.getUint32(at + 12)]
  }
  return svgSize(text(0, SVG_HEAD))
}

export function imageSize(bytes: Uint8Array): Size | null {
  try {
    const size = read(bytes)
    return size?.every((side) => Number.isFinite(side) && side > 0) ? size : null
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

export function rememberedSizes() {
  const users = new Map<string, Map<string, Size>>()
  return {
    of: (userId: string): ImageSizes => Object.fromEntries(users.get(userId) ?? []),
    keep(userId: string, images: readonly { hash: string; pixels: Size | null }[]) {
      const known = users.get(userId) ?? new Map<string, Size>()
      users.delete(userId)
      users.set(userId, known)
      for (const { hash, pixels } of images) {
        known.delete(hash)
        if (pixels) known.set(hash, pixels)
      }
      for (const hash of known.keys()) {
        if (known.size <= IMAGES) break
        known.delete(hash)
      }
      for (const user of users.keys()) {
        if (users.size <= USERS) break
        users.delete(user)
      }
    },
  }
}
