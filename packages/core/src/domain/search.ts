/**
 * The Browse query language, shared by Browse, `card.search` and `card.count`.
 *
 *   tag:biology::krebs*   deck:"Molecular Biology"   note:Basic   is:suspended   -is:new   mitochondria
 *   cid:<id>,<id>
 *
 * Terms are ANDed (there is no `OR`: it's searched as text). `-` negates a term. Values may be
 * quoted; `*` matches any characters. `tag:x` also matches tags nested under x, `deck:x` also
 * matches its subdecks, `note:x` matches cards whose note is of the note type named x (Anki's
 * `note:`), `cid:` the cards of those ids (Anki's: what a proposal's "Open in Browse" opens),
 * `nid:` the cards of those notes. `Level:N5` matches cards whose note has a field named Level holding exactly N5 (Anki's field
 * search: the whole field, `*` for any characters, `Level:*N5*` for one holding it), when a note
 * type of the library has a field of that name. Any other `key:` is text (`3:1`, a URL, `c1::`).
 * Matching is case-insensitive.
 *
 * Anki's numbers and dates: `prop:pos<=2000` (a new card's place in the new-card order, 1 the
 * first: Anki's position), `prop:ivl>=30` (days), `prop:due<=0` (days from today: 0 today, negative
 * overdue; studied cards), `prop:reps=0`, `prop:lapses>3`, with `<`, `<=`, `>`, `>=`, `=` or `!=`;
 * `added:7` (cards added in the last 7 study days, 1 today), `rated:7` (answered in the last 7),
 * `rated:7:1` (graded Again; 2 Hard, 3 Good, 4 Easy).
 */
export type SearchField =
  'tag' | 'deck' | 'note' | 'is' | 'cid' | 'nid' | 'prop' | 'added' | 'rated' | 'field' | 'text'

export const searchProperties = ['pos', 'ivl', 'due', 'reps', 'lapses'] as const
export type SearchProperty = (typeof searchProperties)[number]
type Comparison = '<' | '<=' | '>' | '>=' | '=' | '!='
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
  /** A `prop:` term's comparison: the property, how, and the number. */
  compare?: { property: SearchProperty; op: Comparison; number: number }
  /** An `added:` or `rated:` term's days (1 is today); a `rated:` term's grade, 1–4. */
  days?: number
  grade?: 1 | 2 | 3 | 4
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
    const known =
      name !== undefined &&
      ['tag', 'deck', 'note', 'is', 'cid', 'nid', 'prop', 'added', 'rated'].includes(name)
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
      ...numbersOf(field, value.toLowerCase()),
    })
  }
  return terms
}

/** A `prop:`, `added:` or `rated:` term's numbers, checked as Anki writes them. */
function numbersOf(field: SearchField, value: string): Partial<SearchTerm> {
  if (field === 'prop') {
    const found = /^([a-z]+)(<=|>=|!=|<|>|=)(-?\d+)$/.exec(value)
    if (!found || !(searchProperties as readonly string[]).includes(found[1]!)) {
      throw new SearchSyntaxError(
        `Unknown property "prop:${value}": prop:pos, ivl, due, reps or lapses, then <, <=, >, >=, = or != and a whole number (prop:ivl>=30)`,
      )
    }
    return {
      compare: {
        property: found[1] as SearchProperty,
        op: found[2] as Comparison,
        number: Number(found[3]),
      },
    }
  }
  if (field === 'added' || field === 'rated') {
    const found = (field === 'added' ? /^(\d+)$/ : /^(\d+)(?::([1-4]))?$/).exec(value)
    const days = found ? Number(found[1]) : 0
    if (!found || days < 1) {
      throw new SearchSyntaxError(
        field === 'added'
          ? `"added:${value}" takes a number of days, 1 or more (added:7)`
          : `"rated:${value}" takes a number of days, 1 or more, and maybe a grade 1–4 (rated:7, rated:7:1)`,
      )
    }
    return { days, ...(found[2] ? { grade: Number(found[2]) as 1 | 2 | 3 | 4 } : {}) }
  }
  return {}
}

function compare(actual: number, op: Comparison, wanted: number): boolean {
  switch (op) {
    case '<':
      return actual < wanted
    case '<=':
      return actual <= wanted
    case '>':
      return actual > wanted
    case '>=':
      return actual >= wanted
    case '=':
      return actual === wanted
    case '!=':
      return actual !== wanted
  }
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
  /** Its note's id. */
  noteId: string
  /** A `prop:` property's value; null when the card has none (`pos` once studied, `ivl` new). */
  property?: (property: SearchProperty) => number | null
  /** Study days since it was added: 0 today (read only for an `added:` term). */
  addedDaysAgo?: number
  /** Whether it was answered within `days` study days (1 today), with that grade if given. */
  ratedWithin?: (days: number, grade?: 1 | 2 | 3 | 4) => boolean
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
    case 'nid':
      return term.value.split(',').includes(card.noteId.toLowerCase())
    case 'prop': {
      const { property, op, number } = term.compare!
      const actual = card.property?.(property) ?? null
      return actual !== null && compare(actual, op, number)
    }
    case 'added':
      return card.addedDaysAgo !== undefined && card.addedDaysAgo < term.days!
    case 'rated':
      return card.ratedWithin?.(term.days!, term.grade) ?? false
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
