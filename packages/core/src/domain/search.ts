/**
 * The Browse query language, shared by Browse, `card.search` and `card.count`.
 *
 *   tag:biology::krebs*   deck:"Molecular Biology"   note:Basic   is:suspended   -is:new   mitochondria
 *   cid:<id>,<id>
 *
 * Terms are ANDed (there is no `OR`: it's searched as text). `-` negates a term. Values may be
 * quoted; `*` matches any characters. `tag:x` also matches tags nested under x, `deck:x` also
 * matches its subdecks, `note:x` matches cards whose note is of the note type named x (Anki's
 * `note:`), `cid:` the cards of those ids (Anki's: what a proposal's "Open in Browse" opens).
 * `Level:N5` matches cards whose note has a field named Level holding exactly N5 (Anki's field
 * search: the whole field, `*` for any characters, `Level:*N5*` for one holding it), when a note
 * type of the library has a field of that name. Any other `key:` is text (`3:1`, a URL, `c1::`).
 * Matching is case-insensitive.
 */
export type SearchField = 'tag' | 'deck' | 'note' | 'is' | 'cid' | 'field' | 'text'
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
  /** A `field` term's field name, lowercased. */
  name?: string
  value: string
  negate: boolean
}

export class SearchSyntaxError extends Error {
  override name = 'SearchSyntaxError'
}

// A key is letters, digits, `_` or `-`, in any script: field names aren't only English.
const TOKEN = /(-?)(?:([\p{L}\p{N}_-]+):)?(?:"([^"]*)"|(\S+))/gu

/**
 * The terms of `query`. `fields`: the library's field names, lowercased, which a `name:value`
 * searches (`Level:N5`); without it, or for another name, `name:value` is text.
 */
export function parseSearch(
  query: string,
  options: { fields?: ReadonlySet<string> } = {},
): SearchTerm[] {
  const terms: SearchTerm[] = []
  for (const match of query.matchAll(TOKEN)) {
    const [, minus, key, quoted, bare] = match
    // A value that opens a quote it never closes (`deck:"Molecular Bio`).
    if (bare?.startsWith('"')) {
      throw new SearchSyntaxError(`Unclosed quote in ${match[0]}`)
    }
    const name = key?.toLowerCase()
    const known = name !== undefined && ['tag', 'deck', 'note', 'is', 'cid'].includes(name)
    const field: SearchField = known
      ? (name as SearchField)
      : name !== undefined && options.fields?.has(name)
        ? 'field'
        : 'text'
    const raw = (quoted ?? bare ?? '').trim()
    const value = field === 'text' && key !== undefined ? `${key}:${raw}` : raw
    if (!value) continue
    if (field === 'is' && !(cardStatuses as readonly string[]).includes(value.toLowerCase())) {
      throw new SearchSyntaxError(`Unknown status "is:${value}"`)
    }
    terms.push({
      field,
      ...(field === 'field' ? { name: name! } : {}),
      value: value.toLowerCase(),
      negate: minus === '-',
    })
  }
  return terms
}

/** What the matcher needs to know about one card. */
export interface SearchableCard {
  id: string
  /** Its note's field values, as plain text. */
  text: string
  tags: readonly string[]
  /** Full deck path, e.g. `Biology::Molecular Biology`. */
  deckPath: string
  /** Its note type's name (read only when the query has a `note:` term). */
  noteType: string
  /** Its note's fields as plain text, by name lowercased (read only for a field term). */
  fields: ReadonlyMap<string, string>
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
    case 'note':
      return pattern(term.value).test(card.noteType)
    case 'is':
      return card.statuses.has(term.value as CardStatus)
    case 'cid':
      return term.value.split(',').includes(card.id.toLowerCase())
    case 'field': {
      // Its whole value, as Anki's field search: a note without the field doesn't match.
      const value = card.fields.get(term.name!)
      return value !== undefined && pattern(term.value).test(value.trim())
    }
    case 'text':
      if (term.value.includes('*')) {
        return new RegExp(pattern(term.value).source.slice(1, -1), 'i').test(card.text)
      }
      return card.text.toLowerCase().includes(term.value)
  }
}

export function matchesSearch(card: SearchableCard, terms: readonly SearchTerm[]): boolean {
  return terms.every((term) => matchesTerm(card, term) !== term.negate)
}
