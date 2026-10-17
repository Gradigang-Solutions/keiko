import type { QueryMap } from '@keiko/commands'
import { cardStatuses, stripHtml } from '@keiko/core'
import { markdownToHtml } from '@keiko/markdown'

export type CardSummary = QueryMap['card.search']['result']['cards'][number]

/** A query's terms as written, for the filter pills (as `parseSearch` splits them). */
export function queryTerms(query: string): { raw: string; field: string | null; value: string }[] {
  const terms: { raw: string; field: string | null; value: string }[] = []
  for (const match of query.matchAll(/(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g)) {
    const [raw, , key, quoted, bare] = match
    const value = quoted ?? bare ?? ''
    const named = key?.toLowerCase()
    // A status the parser doesn't know (`is:su` while typing) is no filter yet.
    const field =
      named === 'tag' || named === 'deck' || named === 'note' || named === 'cid'
        ? named
        : named === 'is' && (cardStatuses as readonly string[]).includes(value.toLowerCase())
          ? named
          : null
    terms.push({ raw, field, value })
  }
  return terms
}

/** `query` with `term` added, or taken out. */
export const withTerm = (query: string, term: string) => `${query.trim()} ${term}`.trim()

export const withoutTerm = (query: string, term: string) =>
  queryTerms(query)
    .filter((t) => t.raw !== term)
    .map((t) => t.raw)
    .join(' ')

/** A deck path as a `deck:` term, quoted when it has spaces. */
export const deckTerm = (path: string) => (/\s/.test(path) ? `deck:"${path}"` : `deck:${path}`)

/** A note type's name as a `note:` term, quoted when it has spaces. */
export const noteTypeTerm = (name: string) => (/\s/.test(name) ? `note:"${name}"` : `note:${name}`)

/** A card's question as one line of text: its Markdown read, its markup gone. */
const questions = new Map<string, { front: string; text: string }>()
export function questionOf(card: Pick<CardSummary, 'id' | 'front'>): string {
  const known = questions.get(card.id)
  if (known?.front === card.front) return known.text
  const text = stripHtml(markdownToHtml(stripHtml(card.front)))
    .replace(/\s+/g, ' ')
    .trim()
  questions.set(card.id, { front: card.front, text })
  return text
}
