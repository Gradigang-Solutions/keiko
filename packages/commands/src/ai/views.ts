import { plainText } from '@keiko/core'

/** How much of a text the AI reads in a list (a card's question or answer); the rest is a read away. */
export const LIST_TEXT = 300
/** How much of one text the AI reads anywhere else (a field, a summary). */
const TEXT = 4000
/** How many rows of a list the AI reads; past them, it narrows its query. */
export const LIST_ROWS = 50

const looksLikeHtml = (text: string) => /<\/?[a-z][^>]*>/i.test(text)

/** A text cut to `max` characters, saying how much is left out. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}… [${text.length - max} more characters]`
}

/** HTML (a card face, a field) as plain text, at most `max` characters. */
export const readable = (html: string, max = TEXT) => clip(plainText(html), max)

/** A list's first `LIST_ROWS` rows, and how many more there are. */
export function firstRows<T>(rows: readonly T[]): { rows: T[]; more?: number } {
  return rows.length > LIST_ROWS
    ? { rows: rows.slice(0, LIST_ROWS), more: rows.length - LIST_ROWS }
    : { rows: [...rows] }
}

/**
 * A query's result as the AI reads it (architecture/ai.md §4): what carries nothing left out (null,
 * false, empty, counts that are all zero), HTML as plain text, a long text cut. Its own view
 * (`forAi`) has already kept only what the AI acts on.
 */
export function compactForAi(value: unknown): unknown {
  if (typeof value === 'string') return looksLikeHtml(value) ? readable(value) : clip(value, TEXT)
  if (Array.isArray(value)) return value.map(compactForAi)
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  const counts = entries.every(([, v]) => typeof v === 'number')
  if (counts && entries.length > 0 && entries.every(([, v]) => v === 0)) return undefined
  const kept: Record<string, unknown> = {}
  for (const [key, raw] of entries) {
    const v = compactForAi(raw)
    const empty =
      v === undefined ||
      v === null ||
      v === false ||
      v === '' ||
      (Array.isArray(v) && v.length === 0) ||
      (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0)
    if (!empty) kept[key] = v
  }
  return kept
}

/** `row` without its counts that are zero (a topic with no material, a deck nothing is due in). */
export function withoutZeros<T extends Record<string, unknown>>(row: T): Partial<T> {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== 0)) as Partial<T>
}
