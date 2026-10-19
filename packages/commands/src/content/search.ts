import {
  dueKind,
  hex,
  matchesSearch,
  newOrderKey,
  parseSearch,
  SearchSyntaxError,
  type CardRow,
  type CardStatus,
  type SearchTerm,
  type ReadTables,
  type StudyView,
  sha256,
  utf8,
} from '@keiko/core'
import { z } from 'zod'
import { browseOrders } from '../define.ts'
import { CommandError } from '../errors.ts'
import { allNoteTypes, deckPath } from './lookup.ts'
import type { cardContents } from './render.ts'

function statusesOf(view: StudyView, card: CardRow): Set<CardStatus> {
  const state = view.states.get(card.id)?.state ?? 'new'
  const statuses = new Set<CardStatus>([state === 'relearning' ? 'learning' : state])
  const kind = dueKind(view, card)
  if (kind === 'review' || kind === 'learning') statuses.add('due')
  if (card.suspended) statuses.add('suspended')
  if (card.buriedUntil !== null && card.buriedUntil > view.now) statuses.add('buried')
  if (card.flag !== null) statuses.add('flagged')
  return statuses
}

function parse(query: string, fields: ReadonlySet<string>): SearchTerm[] {
  try {
    return parseSearch(query, { fields })
  } catch (error) {
    if (error instanceof SearchSyntaxError) throw new CommandError('invalidParams', error.message)
    throw error
  }
}

/** The Browse query language (`@keiko/core` search), as the AI and MCP clients are told it. */
export const searchQuery = z
  .string()
  .describe(
    'Terms are ANDed; - negates one; quote values with spaces; * matches any characters; case-insensitive. tag:name (and its nested tags), deck:name (and its subdecks), note:"note type", is:new|learning|review|due|suspended|buried|flagged, cid:id,id, a note field by its name as Anki does (Level:N5 matches the whole field, Level:*N5* one holding it), and plain words search the notes\' text. An empty query is every card.',
  )

/** Each note's note type name, by note id: what `note:` terms match. */
async function noteTypeNames(store: ReadTables): Promise<Map<string, string>> {
  const names = new Map((await allNoteTypes(store)).map((type) => [type.id, type.name]))
  const byNote = new Map<string, string>()
  for (const note of await store.all('notes')) {
    byNote.set(note.id, names.get(note.noteTypeId) ?? '')
  }
  return byNote
}

/** The field names of the library's note types, lowercased: what `name:value` can search. */
async function fieldNames(store: ReadTables): Promise<Set<string>> {
  const names = new Set<string>()
  for (const type of await allNoteTypes(store)) {
    for (const field of type.fields) names.add(field.name.toLowerCase())
  }
  return names
}

const noFields: ReadonlyMap<string, string> = new Map()

/**
 * The view's cards that a Browse query finds, newest first. `contents` gives a card's note text,
 * read only when the query searches text, and its fields, only for a field term; notes' types
 * are read only for a `note:` term.
 */
export async function searchCards(
  store: ReadTables,
  view: StudyView,
  contents: {
    textOf: (card: CardRow) => Promise<string>
    fieldsOf: (card: CardRow) => Promise<ReadonlyMap<string, string>>
  },
  query: string,
): Promise<CardRow[]> {
  // Only a `name:` that isn't a known key can be a field: the note types are read for those.
  const named = /(?:^|\s)-?[\p{L}\p{N}_-]+:/u.test(query)
  const terms = parse(query, named ? await fieldNames(store) : new Set())
  const needsText = terms.some((term) => term.field === 'text')
  const needsFields = terms.some((term) => term.field === 'field')
  const noteTypes = terms.some((term) => term.field === 'note') ? await noteTypeNames(store) : null
  const matches: CardRow[] = []
  for (const card of view.cards) {
    const searchable = {
      id: card.id,
      text: needsText ? await contents.textOf(card) : '',
      tags: card.tags,
      deckPath: deckPath(view.decks, card.deckId),
      noteType: noteTypes?.get(card.noteId) ?? '',
      fields: needsFields ? await contents.fieldsOf(card) : noFields,
      statuses: statusesOf(view, card),
    }
    if (matchesSearch(searchable, terms)) matches.push(card)
  }
  return matches.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}

/** Browse's orders, which a search sorts by too. */
const searchOrders = browseOrders

/** What cards can be sorted by: a search order, a note field (`field:Level`), or chance. */
type SortBy = (typeof searchOrders)[number] | `field:${string}` | 'random'

export interface SortKey {
  by: SortBy
  descending?: boolean | undefined
  /** For a field: its values in the order wanted; values it doesn't list come after. */
  order?: readonly string[] | undefined
}

/** One way to sort cards, as `card.search` and `card.reposition` take it. */
function sortKey(random: boolean) {
  const by = z.union([
    z.enum(searchOrders),
    z.templateLiteral(['field:', z.string().min(1)]),
    ...(random ? [z.literal('random')] : []),
  ])
  return z
    .object({
      by: by.describe(
        `created (newest first by default), due (new cards last), front (the note's text), deck, interval, lapses, field:<name> (a note field, e.g. field:Level; numbers inside the text compare by value, so L2 comes before L10; cards without it come last either way)${random ? ', or random (a shuffle)' : ''}.`,
      ),
      descending: z.boolean().optional(),
      order: z
        .array(z.string())
        .min(1)
        .max(100)
        .optional()
        .describe(
          "For a field: its values in the order wanted (['N5','N4','N3']), case-insensitive; values not listed come after them, then cards without the field.",
        ),
    })
    .refine((key) => key.order === undefined || key.by.startsWith('field:'), {
      message: 'order only goes with a field (by: field:<name>)',
    })
}

/** `card.search`'s order: one sort key, or several, each breaking the ties of the one before. */
export const searchSort = z.union([sortKey(false), z.array(sortKey(false)).min(1).max(5)])

/** `card.reposition`'s order, which may shuffle (`random`). */
export const repositionSort = z.array(sortKey(true)).min(1).max(5)

/** Compares text as people read it: case aside, numbers inside by value (L2 before L10). */
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/**
 * A card's place in the new-card queue now, as the new-card index reads it (`newOrderKey`, then
 * its id): what a reposition keeps for cards its sort keys leave tied.
 */
export function queueKey(card: CardRow): string {
  const order = card.order ?? { hlc: card.createdHlc, position: card.createdPosition }
  return `${newOrderKey(order.hlc, order.position)}|${card.id}`
}

/**
 * Sorts cards by `keys`, each breaking the ties of the one before, then by `tieBreak`. A field's
 * cards without it come last whichever the direction; `random` shuffles by a hash of `seed` and
 * the card's id, so the same seed gives the same order.
 */
export async function sortCards(
  view: StudyView,
  contents: Pick<ReturnType<typeof cardContents>, 'textOf' | 'fieldsOf'>,
  cards: readonly CardRow[],
  keys: readonly SortKey[],
  options: { seed?: string; tieBreak: (a: CardRow, b: CardRow) => number },
): Promise<CardRow[]> {
  const state = (card: CardRow) => view.states.get(card.id) ?? null
  type Value = number | string | null
  const valueOf = async (card: CardRow, key: SortKey): Promise<Value> => {
    if (key.by.startsWith('field:')) {
      const value = (await contents.fieldsOf(card)).get(key.by.slice(6).toLowerCase())?.trim()
      if (!value) return null
      if (!key.order) return value
      const rank = key.order.findIndex((wanted) => natural.compare(wanted.trim(), value) === 0)
      // Listed values by their place; the others after them, among themselves as text.
      return rank >= 0 ? `0${String(rank).padStart(3, '0')}` : `1${value}`
    }
    switch (key.by) {
      case 'random':
        return hex(sha256(utf8(`${options.seed ?? ''}:${card.id}`))).slice(0, 12)
      case 'created':
        return card.createdAt
      case 'due': {
        const s = state(card)
        return !s || s.state === 'new' ? Number.POSITIVE_INFINITY : view.dueOf(card.id)
      }
      case 'front':
        return (await contents.textOf(card)).toLocaleLowerCase()
      case 'deck':
        return deckPath(view.decks, card.deckId).toLocaleLowerCase()
      case 'interval':
        return state(card)?.interval ?? 0
      case 'lapses':
        return state(card)?.lapses ?? 0
      default:
        return null
    }
  }
  const keyed = await Promise.all(
    cards.map(async (card) => ({
      card,
      values: await Promise.all(keys.map((key) => valueOf(card, key))),
    })),
  )
  const compare = (a: Value, b: Value, key: SortKey): number => {
    // Missing comes last, whichever the direction.
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
    const order =
      typeof a === 'string' && typeof b === 'string'
        ? natural.compare(a, b)
        : a < b
          ? -1
          : a > b
            ? 1
            : 0
    const descending = key.descending ?? key.by === 'created'
    return descending ? -order : order
  }
  return keyed
    .toSorted((a, b) => {
      for (const [i, key] of keys.entries()) {
        const order = compare(a.values[i]!, b.values[i]!, key)
        if (order !== 0) return order
      }
      return options.tieBreak(a.card, b.card)
    })
    .map(({ card }) => card)
}
