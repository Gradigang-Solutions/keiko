import { createHash } from 'node:crypto'
import { MEDIA_NAME, MEDIA_NAME_MAX, type JsonValue } from '@keiko/core'
import { AddressError, fetchAddress, type ImageNet } from './addresses.ts'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_BATCH_BYTES = 200 * 1024 * 1024
const FETCH_MS = 40_000
const FETCHES = 8

export interface SentImage {
  name: string
  hash: string
  size: number
  bytes(): Promise<Uint8Array>
}

export interface ImageFiles {
  fits(userId: string, images: readonly SentImage[]): Promise<boolean>
  store(userId: string, images: readonly SentImage[]): Promise<void>
}

export interface LoadedImages {
  images: SentImage[]
  problems: string[]
}

export interface ImageSource {
  names: readonly string[]
  problems: readonly string[]
  sent: JsonValue
  load(used: ReadonlySet<string>): Promise<LoadedImages>
}

const startsWith = (bytes: Uint8Array, text: string, at = 0) =>
  Buffer.from(bytes.subarray(at, at + text.length)).toString('latin1') === text

const isSvg = (bytes: Uint8Array) =>
  /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:(?:<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[^\]]*\])?[^>]*>)\s*)*<svg[\s>]/i.test(
    new TextDecoder().decode(bytes.subarray(0, 4096)),
  )

const isImage = (bytes: Uint8Array) =>
  startsWith(bytes, '\x89PNG\r\n\x1a\n') ||
  startsWith(bytes, '\xff\xd8\xff') ||
  startsWith(bytes, 'GIF87a') ||
  startsWith(bytes, 'GIF89a') ||
  (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) ||
  (startsWith(bytes, 'ftyp', 4) &&
    /avi[fs]/.test(Buffer.from(bytes.subarray(8, 40)).toString('latin1'))) ||
  isSvg(bytes)

export function imageProblem(bytes: Uint8Array): string | null {
  if (bytes.length > MAX_IMAGE_BYTES) return `is larger than ${MAX_IMAGE_BYTES / 1024 ** 2} MB`
  return isImage(bytes) ? null : "isn't a PNG, JPEG, GIF, WebP, AVIF or SVG image"
}

export const nameProblem = (name: string): string | null =>
  name.length > MEDIA_NAME_MAX || !MEDIA_NAME.test(name)
    ? `needs a name without spaces, brackets, quotes or slashes, ${MEDIA_NAME_MAX} characters at most`
    : null

export const sentImage = (name: string, bytes: Uint8Array): SentImage => ({
  name,
  hash: createHash('sha256').update(bytes).digest('hex'),
  size: bytes.length,
  bytes: async () => bytes,
})

export const NO_IMAGES: ImageSource = {
  names: [],
  problems: [],
  sent: null,
  load: async () => ({ images: [], problems: [] }),
}

export function addressedImages(given: unknown, net: ImageNet): ImageSource {
  if (given === undefined) return NO_IMAGES
  const problems: string[] = []
  const wanted = new Map<string, { at: number; url: string }>()
  if (!Array.isArray(given)) problems.push('images: a list of { name, url }')
  for (const [at, entry] of (Array.isArray(given) ? given : []).entries()) {
    const { name, url } = (entry ?? {}) as { name?: unknown; url?: unknown }
    if (typeof name !== 'string' || typeof url !== 'string') {
      problems.push(`images.${at}: needs a name and a url`)
      continue
    }
    const own = name.normalize('NFC')
    const earlier = wanted.get(own)
    const problem =
      nameProblem(own) ??
      (earlier && earlier.url !== url ? `has the name of images.${earlier.at}` : null)
    if (problem) problems.push(`images.${at}: ${problem}`)
    else if (!earlier) wanted.set(own, { at, url })
  }
  return {
    names: [...wanted.keys()],
    problems,
    sent: [...wanted].map(([name, { url }]) => [name, url]),
    async load(used) {
      const signal = AbortSignal.timeout(FETCH_MS)
      const queue = [...wanted].filter(([name]) => used.has(name))
      const loaded: LoadedImages = { images: [], problems: [] }
      const fetched = new Map<string, Promise<Uint8Array>>()
      let total = 0
      const lane = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const [name, { at, url }] = next
          try {
            const running =
              fetched.get(url) ?? fetchAddress(net, url, { maxBytes: MAX_IMAGE_BYTES, signal })
            const first = !fetched.has(url)
            fetched.set(url, running)
            const bytes = await running
            if (first) total += bytes.length
            const problem =
              total > MAX_BATCH_BYTES
                ? `takes the images past ${MAX_BATCH_BYTES / 1024 ** 2} MB: send fewer at once`
                : imageProblem(bytes)
            if (problem) loaded.problems.push(`images.${at}: ${url} ${problem}`)
            else loaded.images.push(sentImage(name, bytes))
          } catch (error) {
            if (!(error instanceof AddressError)) throw error
            loaded.problems.push(`images.${at}: ${url} ${error.message}`)
          }
        }
      }
      await Promise.all(Array.from({ length: FETCHES }, lane))
      return loaded
    },
  }
}
