// Anki's search language. What Keiko can't answer is refused with why, never quietly empty.

export class SearchSyntaxError extends Error {
  override name = 'SearchSyntaxError'
}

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

const isValues: Record<string, CardStatus> = {
  new: 'new',
  learn: 'learning',
  learning: 'learning',
  review: 'review',
  due: 'due',
  suspended: 'suspended',
  buried: 'buried',
  flagged: 'flagged',
}

const searchProperties = ['pos', 'ivl', 'due', 'reps', 'lapses', 'ease', 's', 'd', 'r'] as const
export type SearchProperty = (typeof searchProperties)[number]
type Comparison = '<' | '<=' | '>' | '>=' | '=' | '!='

export type RecentKind = 'added' | 'rated' | 'introduced' | 'resched'

interface TextMatch {
  pattern: RegExp
  plain?: boolean
}

export type SearchTerm =
  | { kind: 'text'; match: TextMatch }
  | { kind: 'field'; name: RegExp; match: TextMatch }
  | { kind: 'tag'; pattern: RegExp | null }
  | { kind: 'deck'; pattern: RegExp }
  | { kind: 'preset'; pattern: RegExp }
  | { kind: 'note'; pattern: RegExp }
  | { kind: 'card'; ordinal: number | null; pattern: RegExp | null }
  | { kind: 'is'; status: CardStatus }
  | { kind: 'flag'; flag: number }
  | { kind: 'prop'; property: SearchProperty; op: Comparison; number: number }
  | { kind: 'recent'; recent: RecentKind; days: number; grade?: 1 | 2 | 3 | 4 }
  | { kind: 'ids'; of: 'cid' | 'nid' | 'mid' | 'did'; ids: readonly string[] }
  | { kind: 'proposal'; proposalId: string; itemId: string | null }

export type SearchNode =
  | { op: 'and' | 'or'; nodes: SearchNode[] }
  | { op: 'not'; node: SearchNode }
  | { op: 'term'; term: SearchTerm }

type SearchToken = { start: number; end: number } & (
  | { type: 'open' | 'close' | 'and' | 'or' | 'not' }
  | { type: 'word'; text: string; quoted: boolean; negated: boolean }
)

function tokenizeSearch(query: string): SearchToken[] {
  const tokens: SearchToken[] = []
  let i = 0
  while (i < query.length) {
    const char = query[i]!
    if (/\s/.test(char)) {
      i++
      continue
    }
    if (char === '(' || char === ')') {
      tokens.push({ type: char === '(' ? 'open' : 'close', start: i, end: i + 1 })
      i++
      continue
    }
    if (char === '-' && query[i + 1] === '(') {
      tokens.push({ type: 'not', start: i, end: i + 1 })
      i++
      continue
    }
    const start = i
    let text = ''
    let quoted = false
    let inQuotes = false
    while (i < query.length) {
      const c = query[i]!
      if (c === '\\' && i + 1 < query.length) {
        text += c + query[i + 1]
        i += 2
        continue
      }
      if (c === '"') {
        inQuotes = !inQuotes
        quoted = true
        i++
        continue
      }
      if (!inQuotes && (/\s/.test(c) || c === '(' || c === ')')) break
      text += c
      i++
    }
    if (inQuotes) throw new SearchSyntaxError('Unclosed quote in the search')
    const lower = text.toLowerCase()
    if (!quoted && (lower === 'or' || lower === 'and')) {
      tokens.push({ type: lower, start, end: i })
      continue
    }
    const negated = text.startsWith('-') && text.length > 1
    if (text || quoted) {
      const word = negated ? text.slice(1) : text
      tokens.push({ type: 'word', text: word, quoted, negated, start, end: i })
    }
  }
  return tokens
}

export function parseSearch(query: string): SearchNode {
  const tokens = tokenizeSearch(query)
  let at = 0
  const peek = () => tokens[at]

  function parseOr(): SearchNode {
    const nodes = [parseAnd()]
    while (peek()?.type === 'or') {
      at++
      nodes.push(parseAnd())
    }
    return nodes.length === 1 ? nodes[0]! : { op: 'or', nodes }
  }
  function parseAnd(): SearchNode {
    const nodes: SearchNode[] = []
    for (;;) {
      const token = peek()
      if (!token || token.type === 'close' || token.type === 'or') break
      if (token.type === 'and') {
        at++
        continue
      }
      nodes.push(parseUnary())
    }
    if (nodes.length === 0) {
      throw new SearchSyntaxError('A term is missing in the search (an empty "()", or "or" alone)')
    }
    return nodes.length === 1 ? nodes[0]! : { op: 'and', nodes }
  }
  function parseUnary(): SearchNode {
    const token = tokens[at++]!
    if (token.type === 'not') return { op: 'not', node: parseUnary() }
    if (token.type === 'open') {
      const node = parseOr()
      if (tokens[at++]?.type !== 'close') throw new SearchSyntaxError('Unclosed "(" in the search')
      return node
    }
    if (token.type === 'word') {
      const node: SearchNode = { op: 'term', term: parseTerm(token.text) }
      return token.negated ? { op: 'not', node } : node
    }
    throw new SearchSyntaxError(`Unexpected "${token.type === 'close' ? ')' : token.type}"`)
  }

  if (tokens.length === 0) return { op: 'and', nodes: [] }
  const tree = parseOr()
  if (at < tokens.length) throw new SearchSyntaxError('Unmatched ")" in the search')
  return tree
}

function keyEnd(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === ':') return i
  }
  return -1
}

const unescaped = (text: string) => text.replace(/\\(.)/g, '$1')

const escapeRegExp = (text: string) => text.replace(/[.+?^${}()|[\]\\*]/g, '\\$&')

function globSource(text: string): string {
  let source = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (c === '\\' && i + 1 < text.length) source += escapeRegExp(text[++i]!)
    else if (c === '*') source += '.*'
    else if (c === '_') source += '.'
    else source += escapeRegExp(c)
  }
  return source
}

const glob = (text: string) => new RegExp(`^${globSource(text)}$`, 'isu')

const nested = (text: string) => new RegExp(`^${globSource(text)}(?:::.*)?$`, 'isu')

function regExp(source: string): RegExp {
  try {
    return new RegExp(source, 'iu')
  } catch {
    throw new SearchSyntaxError(`"re:${source}" isn't a valid regular expression`)
  }
}

const withoutMarks = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '')

function textMatch(value: string, whole: boolean): TextMatch {
  const lower = value.toLowerCase()
  if (lower.startsWith('re:')) return { pattern: regExp(unescaped(value.slice(3))) }
  if (lower.startsWith('nc:'))
    return { ...textMatch(withoutMarks(value.slice(3)), whole), plain: true }
  if (!whole && lower.startsWith('w:')) {
    const word = '[\\p{L}\\p{N}_]'
    return { pattern: new RegExp(`(?<!${word})${globSource(value.slice(2))}(?!${word})`, 'isu') }
  }
  return { pattern: whole ? glob(value) : new RegExp(globSource(value), 'isu') }
}

const KEYS = new Set([
  'tag',
  'deck',
  'preset',
  'note',
  'card',
  'is',
  'flag',
  'prop',
  'added',
  'rated',
  'introduced',
  'resched',
  'edited',
  'nid',
  'cid',
  'mid',
  'did',
  'dupe',
  'proposal',
  're',
  'w',
  'nc',
])

function parseTerm(text: string): SearchTerm {
  const end = keyEnd(text)
  const key = end > 0 ? unescaped(text.slice(0, end)).toLowerCase() : null
  if (key === null || key === 're' || key === 'w' || key === 'nc') {
    return { kind: 'text', match: textMatch(text, false) }
  }
  const raw = text.slice(end + 1)
  const value = unescaped(raw)
  const lower = value.toLowerCase()
  const inner = key === 'field' ? keyEnd(raw) : -1
  if (inner > 0 && !/^(re|nc)$/i.test(raw.slice(0, inner))) {
    return {
      kind: 'field',
      name: glob(raw.slice(0, inner)),
      match: textMatch(raw.slice(inner + 1), true),
    }
  }
  if (!KEYS.has(key)) {
    return { kind: 'field', name: glob(text.slice(0, end)), match: textMatch(raw, true) }
  }
  switch (key) {
    case 'tag':
      return { kind: 'tag', pattern: lower === 'none' ? null : nested(raw) }
    case 'deck':
      if (lower === 'filtered' || lower === 'current') {
        throw new SearchSyntaxError(
          `"deck:${value}": Keiko has no ${lower === 'filtered' ? 'filtered decks' : 'current deck'}; name the deck`,
        )
      }
      return { kind: 'deck', pattern: nested(raw) }
    case 'preset':
      return { kind: 'preset', pattern: glob(raw) }
    case 'note':
      return { kind: 'note', pattern: glob(raw) }
    case 'card':
      return /^\d+$/.test(value)
        ? { kind: 'card', ordinal: Number(value), pattern: null }
        : { kind: 'card', ordinal: null, pattern: glob(raw) }
    case 'is': {
      if (lower === 'buried-manually' || lower === 'buried-sibling') {
        throw new SearchSyntaxError(
          `"is:${value}": Keiko doesn't keep why a card was buried; use is:buried`,
        )
      }
      const status = isValues[lower]
      if (!status) {
        throw new SearchSyntaxError(
          `Unknown status "is:${value}": is:new, learn, review, due, suspended, buried or flagged`,
        )
      }
      return { kind: 'is', status }
    }
    case 'flag':
      if (!/^[0-7]$/.test(value)) {
        throw new SearchSyntaxError(
          `"flag:${value}" takes 0 (no flag) to 7; for a note field named Flag, write field:Flag:…`,
        )
      }
      return { kind: 'flag', flag: Number(value) }
    case 'prop': {
      const found = /^([a-z]+)(<=|>=|!=|<|>|=)(-?\d+(?:\.\d+)?)$/.exec(lower)
      if (!found || !(searchProperties as readonly string[]).includes(found[1]!)) {
        throw new SearchSyntaxError(
          `Unknown property "prop:${value}": prop:ivl, due, reps, lapses, ease, pos, s, d or r, then <, <=, >, >=, = or != and a number (prop:ivl>=30)`,
        )
      }
      return {
        kind: 'prop',
        property: found[1] as SearchProperty,
        op: found[2] as Comparison,
        number: Number(found[3]),
      }
    }
    case 'added':
    case 'rated':
    case 'introduced':
    case 'resched': {
      const found = (key === 'rated' ? /^(\d+)(?::([1-4]))?$/ : /^(\d+)$/).exec(value)
      const days = found ? Number(found[1]) : 0
      if (!found || days < 1) {
        throw new SearchSyntaxError(
          key === 'rated'
            ? `"rated:${value}" takes a number of days, 1 or more, and maybe a grade 1–4 (rated:7, rated:7:1)`
            : `"${key}:${value}" takes a number of days, 1 or more (${key}:7)`,
        )
      }
      return {
        kind: 'recent',
        recent: key,
        days,
        ...(found[2] ? { grade: Number(found[2]) as 1 | 2 | 3 | 4 } : {}),
      }
    }
    case 'edited':
      throw new SearchSyntaxError(`"edited:${value}": Keiko doesn't keep when a note was edited`)
    case 'dupe':
      throw new SearchSyntaxError(`"dupe:" isn't supported: search the field instead (Front:"…")`)
    case 'proposal': {
      const [proposalId = '', itemId, ...rest] = value.split('/').map((part) => part.trim())
      if (!proposalId || itemId === '' || rest.length > 0) {
        throw new SearchSyntaxError(
          `"proposal:${value}" takes a proposal's id, and maybe one of its items' (proposal:<id>/<itemId>)`,
        )
      }
      return { kind: 'proposal', proposalId, itemId: itemId ?? null }
    }
    default:
      return {
        kind: 'ids',
        of: key as 'cid' | 'nid' | 'mid' | 'did',
        ids: value
          .split(',')
          .map((id) => id.trim().toLowerCase())
          .filter(Boolean),
      }
  }
}

export function searchTerms(node: SearchNode): SearchTerm[] {
  if (node.op === 'term') return [node.term]
  if (node.op === 'not') return searchTerms(node.node)
  return node.nodes.flatMap(searchTerms)
}

// Every term the app writes into a query is made here, never by hand.
export function queryTerm(key: string, value: string): string {
  return `${key}:"${value.replace(/[\\*_"():]/g, '\\$&')}"`
}

export const searchStatus = (value: string): CardStatus | null =>
  isValues[value.toLowerCase()] ?? null

export interface TopLevelTerm {
  start: number
  end: number
  text: string
  negated: boolean
  key: string | null
  value: string
}

export function topLevelTerms(query: string): TopLevelTerm[] {
  let tokens: SearchToken[]
  try {
    tokens = tokenizeSearch(query)
  } catch {
    return []
  }
  const terms: TopLevelTerm[] = []
  let depth = 0
  for (const token of tokens) {
    if (token.type === 'open') depth++
    else if (token.type === 'close') depth--
    else if (depth === 0 && token.type === 'or') return []
    else if (depth === 0 && token.type === 'word') {
      const end = keyEnd(token.text)
      terms.push({
        start: token.start,
        end: token.end,
        text: query.slice(token.start, token.end),
        negated: token.negated,
        key: end > 0 ? unescaped(token.text.slice(0, end)).toLowerCase() : null,
        value: unescaped(end > 0 ? token.text.slice(end + 1) : token.text),
      })
    }
  }
  return terms
}

export function withQueryTerm(query: string, term: string): string {
  const current = query.trim()
  if (!current) return term
  let tokens: SearchToken[] = []
  try {
    tokens = tokenizeSearch(current)
  } catch {
    // An unreadable query stays as it is; the term goes after it.
  }
  let depth = 0
  let or = false
  for (const token of tokens) {
    if (token.type === 'open') depth++
    else if (token.type === 'close') depth--
    else if (depth === 0 && token.type === 'or') or = true
  }
  return or ? `(${current}) ${term}` : `${current} ${term}`
}

export function withoutQueryTerm(query: string, text: string): string {
  const term = topLevelTerms(query).find((t) => t.text === text)
  if (!term) return query
  const before = query.slice(0, term.start).trimEnd()
  const after = query.slice(term.end).trimStart()
  return before && after ? `${before} ${after}` : before || after
}

export interface SearchableCard {
  id: string
  noteId: string
  text: string
  tags: readonly string[]
  deckPath: string
  deckId: string
  noteType: string
  noteTypeId: string
  preset?: string | null
  template?: { name: string; ordinal: number } | null
  fields: ReadonlyMap<string, string>
  files: ReadonlyMap<string, readonly string[]>
  statuses: ReadonlySet<CardStatus>
  flag: number
  property?: (property: SearchProperty) => number | null
  recent?: (kind: RecentKind, days: number, grade?: 1 | 2 | 3 | 4) => boolean
  proposed?: (proposalId: string, itemId: string | null) => boolean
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
      return Math.abs(actual - wanted) < 1e-9
    case '!=':
      return Math.abs(actual - wanted) >= 1e-9
  }
}

const textMatches = (match: TextMatch, text: string) =>
  match.pattern.test(match.plain ? withoutMarks(text) : text)

function fileMatches({ pattern, plain }: TextMatch, name: string): boolean {
  const read = plain ? withoutMarks(name) : name
  return pattern.test(read.replace(/(?<=.)\.[^.]*$/, '')) || pattern.exec(read)?.[0] === read
}

function matchesTerm(card: SearchableCard, term: SearchTerm): boolean {
  switch (term.kind) {
    case 'text':
      return (
        textMatches(term.match, card.text) ||
        [...card.files.values()].flat().some((file) => fileMatches(term.match, file))
      )
    case 'field':
      for (const [name, value] of card.fields) {
        if (!term.name.test(name)) continue
        const text = value.trim()
        const files = card.files.get(name) ?? []
        if ((text || files.length === 0) && textMatches(term.match, text)) return true
        if (files.some((file) => fileMatches(term.match, file))) return true
      }
      return false
    case 'tag':
      return term.pattern === null
        ? card.tags.length === 0
        : card.tags.some((tag) => term.pattern!.test(tag))
    case 'deck':
      return term.pattern.test(card.deckPath)
    case 'preset':
      return card.preset != null && term.pattern.test(card.preset)
    case 'note':
      return term.pattern.test(card.noteType)
    case 'card':
      if (!card.template) return false
      return term.ordinal !== null
        ? card.template.ordinal === term.ordinal
        : term.pattern!.test(card.template.name)
    case 'is':
      return card.statuses.has(term.status)
    case 'flag':
      return card.flag === term.flag
    case 'prop': {
      const actual = card.property?.(term.property) ?? null
      return actual !== null && compare(actual, term.op, term.number)
    }
    case 'recent':
      return card.recent?.(term.recent, term.days, term.grade) ?? false
    case 'ids': {
      const id = { cid: card.id, nid: card.noteId, mid: card.noteTypeId, did: card.deckId }[term.of]
      return term.ids.includes(id.toLowerCase())
    }
    case 'proposal':
      return card.proposed?.(term.proposalId, term.itemId) ?? false
  }
}

export function matchesSearch(card: SearchableCard, node: SearchNode): boolean {
  switch (node.op) {
    case 'term':
      return matchesTerm(card, node.term)
    case 'not':
      return !matchesSearch(card, node.node)
    case 'and':
      return node.nodes.every((child) => matchesSearch(card, child))
    case 'or':
      return node.nodes.some((child) => matchesSearch(card, child))
  }
}
