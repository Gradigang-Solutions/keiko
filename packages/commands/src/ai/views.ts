import { isStatusTag, mediaNameIn, plainText } from '@keiko/core'
import { PAGE_ROWS } from '../paging.ts'

/** Short, so a page of cards stays whole under the tool result's cut. */
export const LIST_TEXT = 150
export const FACE_TEXT = 4000
const LIST_ROWS = 50

/** Says how much is cut: the AI reads source it writes back whole (card_get). */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}… [${text.length - max} more characters]`
}

/** Anki's status tags (`leech`, `marked`) say how a card went, not what it's about. */
export function tagsLine(tags: readonly string[]): string {
  const status = tags.filter(isStatusTag)
  const topics = tags.filter((tag) => !isStatusTag(tag))
  return `topics ${topics.join(', ') || 'none'}${status.length > 0 ? `; Anki tags ${status.join(', ')}` : ''}`
}

export const readable = (html: string, max: number) => clip(plainText(html), max)

const ADDRESS_TEXT = 100
const MEDIA_TAG = /<(img|video)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function sourceIn(attributes: string): string {
  for (const [, name, double, single, bare] of attributes.matchAll(ATTRIBUTE))
    if (name!.toLowerCase() === 'src') return (double ?? single ?? bare ?? '').trim()
  return ''
}

function mediaMark(kind: string, source: string): string {
  const name = /^(https?:)?\/\//i.test(source)
    ? clip(plainText(source), ADDRESS_TEXT)
    : mediaNameIn(source)
  return name ? `[${kind}: ${escaped(name)}]` : `[${kind}]`
}

export const markedText = (html: string): string =>
  plainText(
    html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(MEDIA_TAG, (_, tag: string, attributes: string) =>
        mediaMark(tag.toLowerCase() === 'img' ? 'image' : 'video', sourceIn(attributes)),
      )
      .replace(/\[sound:([^\]]*)\]/gi, '[sound: $1]')
      .replace(/<svg(?=[\s/>])/gi, '[drawing] $&'),
  ).trim()

export const faceText = (html: string, max: number) => clip(markedText(html), max)

export function aboveAnswer(front: string, above: string | null): string {
  const text = markedText(above ?? '')
  const question = markedText(front)
  return text.startsWith(question) ? text.slice(question.length).trim() : text
}

export function firstRows<T>(rows: readonly T[]): { rows: T[]; more?: number } {
  return rows.length > LIST_ROWS
    ? { rows: rows.slice(0, LIST_ROWS), more: rows.length - LIST_ROWS }
    : { rows: [...rows] }
}

/** Only `undefined` keys go, as in JSON: what the AI reads is its view's choice (`forAi`). */
export function compactForAi(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => compactForAi(item) ?? null)
  if (value === null || typeof value !== 'object') return value
  const kept: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value)) if (v !== undefined) kept[key] = compactForAi(v)
  return kept
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

interface Slot {
  path: string
  holder: Record<string | number, Json>
  key: string | number
  size: number
}

function slots(root: { result: Json }, kind: 'list' | 'text', skip: ReadonlySet<string>): Slot[] {
  const found: Slot[] = []
  const walk = (holder: Record<string | number, Json>, key: string | number, path: string) => {
    if (skip.has(path)) return
    const value = holder[key]!
    const wanted = kind === 'list' ? Array.isArray(value) : typeof value === 'string'
    if (wanted) found.push({ path, holder, key, size: JSON.stringify(value).length })
    // An array holds its rows by index, as an object holds its values by key.
    const rows = value as unknown as Record<number, Json>
    if (Array.isArray(value)) value.forEach((_, i) => walk(rows, i, `${path}[${i}]`))
    else if (value !== null && typeof value === 'object')
      for (const k of Object.keys(value)) walk(value, k, `${path}.${k}`)
  }
  walk(root as Record<string, Json>, 'result', 'result')
  return found.toSorted((a, b) => b.size - a.size)
}

const NOTE_ROOM = 600

/**
 * A cut text becomes `{ excerpt, characters }`, never a value that could be written back as the
 * text; `cut` says what was left out, outside the values.
 */
export function fitForAi(value: unknown, max: number, readOn: ReadOn = noReadOn): string {
  const whole = JSON.stringify(value ?? null)
  if (whole.length <= max) return whole
  const reply = { cut: '', result: JSON.parse(whole) as Json }
  const room = max - NOTE_ROOM
  const size = () => JSON.stringify(reply).length
  const done = new Set<string>()
  const said: string[] = []
  // Each list keeps the most rows that fit (found by halving), at least one; a list whose first row
  // is too long is left whole, for its texts to be cut.
  for (let slot = slots(reply, 'list', done)[0]; slot && size() > room;) {
    const list = slot.holder[slot.key] as Json[]
    const rows = [...list]
    let [low, high] = [0, rows.length]
    while (low < high) {
      const mid = Math.ceil((low + high) / 2)
      list.splice(0, list.length, ...rows.slice(0, mid))
      if (size() <= room) low = mid
      else high = mid - 1
    }
    list.splice(0, list.length, ...rows.slice(0, low === 0 ? rows.length : low))
    done.add(slot.path)
    if (low > 0 && low < rows.length)
      said.push(`${slot.path} has its first ${low} of ${rows.length} rows`)
    slot = slots(reply, 'list', done)[0]
  }
  for (let slot = slots(reply, 'text', done)[0]; slot && size() > room;) {
    const text = slot.holder[slot.key] as string
    const keep = Math.max(0, text.length - (size() - room) - 60)
    slot.holder[slot.key] = { excerpt: text.slice(0, keep), characters: text.length }
    done.add(slot.path)
    said.push(
      `${slot.path} is an excerpt (its first ${keep} of ${text.length} characters), not the text: never write it back as one`,
    )
    slot = slots(reply, 'text', done)[0]
  }
  reply.cut = `The result is ${whole.length} characters, more than the ${max} read at once: ${said.join('; ')}.${advice(readOn)}`
  return JSON.stringify(reply)
}

export interface ReadOn {
  narrow: boolean
  page: boolean
  subtree: boolean
}
const noReadOn: ReadOn = { narrow: false, page: false, subtree: false }

function advice({ narrow, page, subtree }: ReadOn): string {
  const paged = `a page at a time: pass limit (${PAGE_ROWS} rows is a good page; fewer when a page is cut), then the nextCursor each page gives as cursor`
  const text =
    narrow && page
      ? ` Narrow the call (its params), or read the rest ${paged}.`
      : narrow
        ? ' Narrow the call (its params) to read the rest.'
        : page
          ? ` Read the rest ${paged}.`
          : ''
  return subtree ? `${text} rootId reads one subtree alone, whole.` : text
}
