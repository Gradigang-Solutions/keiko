import { createHash } from 'node:crypto'
import { MEDIA_NAME, MEDIA_NAME_MAX, type JsonValue } from '@keiko/core'
import { AddressError, fetchAddress, type ImageNet } from './addresses.ts'
import { imageSize } from './imageSize.ts'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_BATCH_BYTES = 200 * 1024 * 1024
const FETCH_MS = 40_000
const FETCHES = 8

export interface SentImage {
  name: string
  hash: string
  size: number
  pixels: [width: number, height: number] | null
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

const SVG_HEAD = 4096

const isSvg = (bytes: Uint8Array): boolean => {
  const head = new TextDecoder().decode(bytes.subarray(0, SVG_HEAD))
  let at = 0
  for (;;) {
    while (/\s/.test(head[at] ?? '')) at++
    const end = head.startsWith('<?', at)
      ? '?>'
      : head.startsWith('<!--', at)
        ? '-->'
        : /^<!doctype/i.test(head.slice(at, at + 9))
          ? '>'
          : null
    if (!end) return /^<svg[\s>]/i.test(head.slice(at, at + 5))
    const closed = head.indexOf(end, at)
    if (closed < 0) return false
    at = closed + end.length
  }
}

const character = (_: string, hex: string | undefined, decimal: string | undefined) => {
  const code = hex ? parseInt(hex, 16) : Number(decimal)
  return code <= 0x10ffff ? String.fromCodePoint(code) : ''
}

const ACTIVE = [
  /<(?:[^\s<>/:]+:)?(?:script|foreignobject|handler|listener|iframe|object|embed)\b/i,
  /<!entity|<\?xml-stylesheet/i,
  /[\s"'/]on[a-z]+\s*=\s*["']/i,
  /attributename\s*=\s*["']\s*(?:on|(?:[\w.-]+:)?href)/i,
]

const isActive = (bytes: Uint8Array): boolean => {
  const text = new TextDecoder()
    .decode(bytes)
    .replace(/&#(?:x([\da-f]{1,8})|(\d{1,8}));?/gi, character)
  const encoding = /^\s*<\?xml[^>]{0,200}?encoding\s*=\s*["']([^"']*)/i.exec(text)?.[1]
  return (
    (encoding !== undefined && !/^(?:utf-8|us-ascii)$/i.test(encoding)) ||
    ACTIVE.some((pattern) => pattern.test(text)) ||
    /(?:java|vb)script:|data:text\/html/i.test(text.replace(/[\s\p{Cc}]+/gu, ''))
  )
}

const isPicture = (bytes: Uint8Array) =>
  startsWith(bytes, '\x89PNG\r\n\x1a\n') ||
  startsWith(bytes, '\xff\xd8\xff') ||
  startsWith(bytes, 'GIF87a') ||
  startsWith(bytes, 'GIF89a') ||
  (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) ||
  (startsWith(bytes, 'ftyp', 4) &&
    /avi[fs]/.test(Buffer.from(bytes.subarray(8, 40)).toString('latin1')))

export function imageProblem(name: string, bytes: Uint8Array): string | null {
  if (bytes.length > MAX_IMAGE_BYTES) return `is larger than ${MAX_IMAGE_BYTES / 1024 ** 2} MB`
  const named = /\.svg$/i.test(name)
  if (isPicture(bytes)) return named ? "isn't an SVG: name it for what it is" : null
  if (!isSvg(bytes)) return "isn't a PNG, JPEG, GIF, WebP, AVIF or SVG image"
  if (!named) return 'is an SVG: give it a name ending in .svg'
  return isActive(bytes)
    ? 'is an SVG with script, event handlers, embedded pages or entities: take them out'
    : null
}

export const nameProblem = (name: string): string | null =>
  name.length > MEDIA_NAME_MAX || !MEDIA_NAME.test(name)
    ? `needs a name without spaces, brackets, quotes or slashes, ${MEDIA_NAME_MAX} characters at most`
    : null

export const sentImage = (name: string, bytes: Uint8Array): SentImage => ({
  name,
  hash: createHash('sha256').update(bytes).digest('hex'),
  size: bytes.length,
  pixels: imageSize(bytes),
  bytes: async () => bytes,
})

export const NO_IMAGES: ImageSource = {
  names: [],
  problems: [],
  sent: null,
  load: async () => ({ images: [], problems: [] }),
}

export function addressedImages(given: unknown, net: ImageNet, fetchMs = FETCH_MS): ImageSource {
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
      const loaded: LoadedImages = { images: [], problems: [] }
      const late = AbortSignal.timeout(fetchMs)
      const full = new AbortController()
      const signal = AbortSignal.any([late, full.signal])
      let total = 0
      const fetchOnce = remembered((url) =>
        fetchAddress(net, url, {
          maxBytes: MAX_IMAGE_BYTES,
          signal,
          received(size) {
            total += size
            if (total > MAX_BATCH_BYTES) full.abort()
          },
        }),
      )
      const queue = [...wanted].filter(([name]) => used.has(name))
      const lane = async () => {
        for (let next = queue.shift(); next && !full.signal.aborted; next = queue.shift()) {
          const [name, { at, url }] = next
          const refuse = (why: string) => loaded.problems.push(`images.${at}: ${url} ${why}`)
          if (late.aborted) {
            refuse(`wasn't reached within ${fetchMs / 1000} seconds: send fewer at once`)
            continue
          }
          try {
            const bytes = await fetchOnce(url)
            const problem = imageProblem(name, bytes)
            if (problem) refuse(problem)
            else loaded.images.push(sentImage(name, bytes))
          } catch (error) {
            if (!(error instanceof AddressError)) throw error
            refuse(error.message)
          }
        }
      }
      await Promise.all(Array.from({ length: FETCHES }, lane))
      return full.signal.aborted
        ? {
            images: [],
            problems: [
              `images: more than ${MAX_BATCH_BYTES / 1024 ** 2} MB together: send fewer at once`,
            ],
          }
        : loaded
    },
  }
}

function remembered<T>(work: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const running = new Map<string, Promise<T>>()
  return (key) => {
    const known = running.get(key)
    if (known) return known
    const started = work(key)
    running.set(key, started)
    return started
  }
}
