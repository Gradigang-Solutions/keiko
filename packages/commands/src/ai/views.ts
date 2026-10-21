import { plainText } from '@keiko/core'
import { PAGE_ROWS } from '../paging.ts'

/**
 * How much of a text the AI reads in a list (a card's question or answer): short, so a page of
 * cards stays whole under the tool result's cut; the rest is a read away.
 */
export const LIST_TEXT = 150
/** How much of a rendered face the AI reads of one card. */
export const FACE_TEXT = 4000
/** How many rows of a list the AI reads; past them, it narrows its query. */
export const LIST_ROWS = 50

/**
 * A text cut to `max` characters, saying how much is left out. Only for text the AI reads and
 * can't write back (a rendered face): source (a field, a template, a summary) reaches it whole.
 */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}… [${text.length - max} more characters]`
}

/** Rendered HTML (a card face) as plain text, at most `max` characters. */
export const readable = (html: string, max: number) => clip(plainText(html), max)

/** A rendered card face as the AI reads it: plain text, its sound tags left out, cut at `max`. */
export const faceText = (html: string, max: number) =>
  readable(html.replace(/\[sound:[^\]]*\]/gi, ''), max).trim()

/** A list's first `LIST_ROWS` rows, and how many more there are. */
export function firstRows<T>(rows: readonly T[]): { rows: T[]; more?: number } {
  return rows.length > LIST_ROWS
    ? { rows: rows.slice(0, LIST_ROWS), more: rows.length - LIST_ROWS }
    : { rows: [...rows] }
}

/**
 * A query's result as the AI reads it (architecture/ai.md §4): its keys that are `undefined` left
 * out, as JSON leaves them, and nothing else. A value says what it is (`false`, `0`, `null`, `[]`),
 * text comes as written: what the AI reads of a result, and in what form (a face as plain text), is
 * its own view's choice (`forAi`).
 */
export function compactForAi(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => compactForAi(item) ?? null)
  if (value === null || typeof value !== 'object') return value
  const kept: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value)) if (v !== undefined) kept[key] = compactForAi(v)
  return kept
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/** Where a list or a text sits in a reply: what holds it, under which key, and its JSON size. */
interface Slot {
  path: string
  holder: Record<string | number, Json>
  key: string | number
  size: number
}

/** The lists (or texts) in `root`, those under a path in `skip` left out, the largest first. */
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

/** Room kept in a cut reply for its note. */
const NOTE_ROOM = 600

/**
 * A result as JSON of at most `max` characters, about. Past it, the reply is `{ cut, result }`:
 * its largest lists keep their first rows, then its longest texts become an excerpt
 * (`{ excerpt, characters }`: never a value that could be written back as the text), and `cut`
 * says what was left out, outside the values. It advises how to read the rest with the params the
 * call has (`readOn`): narrowing it, paging it, reading a subtree alone; none, without any.
 */
export function fitForAi(value: unknown, max: number, readOn: ReadOn = noReadOn): string {
  const whole = JSON.stringify(value ?? null)
  if (whole.length <= max) return whole
  const reply = { cut: '', result: JSON.parse(whole) as Json }
  const room = max - NOTE_ROOM
  const size = () => JSON.stringify(reply).length
  const done = new Set<string>()
  const said: string[] = []
  // Lists first, the largest first: each keeps the most rows that fit (found by halving), at
  // least one; a list whose first row is too long is left whole, for its texts to be cut.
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
  // Then the longest texts, each cut to what still fits.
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

/** The params a call has to read the rest of a cut result with. */
export interface ReadOn {
  /** Params that narrow what it lists (a query, a filter). */
  narrow: boolean
  /** Paging params (`limit`, `cursor`: paging.ts). */
  page: boolean
  /** A tree's `rootId`: one subtree alone. */
  subtree: boolean
}
const noReadOn: ReadOn = { narrow: false, page: false, subtree: false }

/** What a cut reply advises, by the params its call has. */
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
