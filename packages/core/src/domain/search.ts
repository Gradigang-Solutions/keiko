/**
 * The Browse query language, shared by Browse, `card.search` and `card.count`.
 *
 *   tag:biology::krebs*   deck:"Molecular Biology"   is:suspended   -is:new   mitochondria
 *
 * Terms are ANDed. `-` negates a term. Values may be quoted; `*` matches any characters.
 * `tag:x` also matches tags nested under x, `deck:x` also matches its subdecks.
 * Matching is case-insensitive.
 */
export type SearchField = 'tag' | 'deck' | 'is' | 'text'
export const cardStatuses = [
  'new',
  'learning',
  'review',
  'due',
  'suspended',
  'buried',
  'flagged',
] as const
export type CardStatus = (typeof cardStatuses)[number]

export interface SearchTerm {
  field: SearchField
  value: string
  negate: boolean
}

export class SearchSyntaxError extends Error {
  override name = 'SearchSyntaxError'
}

const TOKEN = /(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g

export function parseSearch(query: string): SearchTerm[] {
  const terms: SearchTerm[] = []
  for (const match of query.matchAll(TOKEN)) {
    const [, minus, key, quoted, bare] = match
    const value = (quoted ?? bare ?? '').trim()
    if (!value) continue
    const field = (key?.toLowerCase() ?? 'text') as SearchField
    if (!['tag', 'deck', 'is', 'text'].includes(field)) {
      throw new SearchSyntaxError(`Unknown search field "${key}:"`)
    }
    if (field === 'is' && !(cardStatuses as readonly string[]).includes(value.toLowerCase())) {
      throw new SearchSyntaxError(`Unknown status "is:${value}"`)
    }
    terms.push({ field, value: value.toLowerCase(), negate: minus === '-' })
  }
  return terms
}

/** What the matcher needs to know about one card. */
export interface SearchableCard {
  front: string
  back: string
  tags: readonly string[]
  /** Full deck path, e.g. `Biology::Molecular Biology`. */
  deckPath: string
  statuses: ReadonlySet<CardStatus>
}

function pattern(value: string): RegExp {
  const escaped = value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`, 'i')
}

function matchesNested(candidate: string, value: string): boolean {
  const exact = pattern(value)
  const nested = pattern(`${value}::*`)
  return exact.test(candidate) || nested.test(candidate)
}

function matchesTerm(card: SearchableCard, term: SearchTerm): boolean {
  switch (term.field) {
    case 'tag':
      return card.tags.some((tag) => matchesNested(tag, term.value))
    case 'deck':
      return matchesNested(card.deckPath, term.value)
    case 'is':
      return card.statuses.has(term.value as CardStatus)
    case 'text':
      if (term.value.includes('*')) {
        const re = new RegExp(pattern(term.value).source.slice(1, -1), 'i')
        return re.test(card.front) || re.test(card.back)
      }
      return (
        card.front.toLowerCase().includes(term.value) ||
        card.back.toLowerCase().includes(term.value)
      )
  }
}

export function matchesSearch(card: SearchableCard, terms: readonly SearchTerm[]): boolean {
  return terms.every((term) => matchesTerm(card, term) !== term.negate)
}
