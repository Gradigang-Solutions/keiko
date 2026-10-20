import {
  builtInNoteTypes,
  daysBetween,
  dueKind,
  flagColors,
  hex,
  matchesSearch,
  newOrderKey,
  parseSearch,
  ratings as ratingOrder,
  searchTerms,
  SearchSyntaxError,
  templateOf,
  type CardRow,
  type CardStatus,
  type NoteTypeRow,
  type ReadTables,
  type RecentKind,
  type ReviewRow,
  type SearchableCard,
  type SearchNode,
  type SearchProperty,
  type StudyView,
  sha256,
  utf8,
} from '@keiko/core'
import { z } from 'zod'
import { browseOrders } from '../define.ts'
import { answeredToday, buriedBySibling } from '../review/siblings.ts'
import { CommandError } from '../errors.ts'
import { allNoteTypes, deckPath } from './lookup.ts'
import type { cardContents } from './render.ts'

/**
 * What `is:` asks of a card. Relearning is learning and review both, as Anki's; a card whose
 * sibling was answered today is buried, not due, while bury related is on (`answered`).
 */
function statusesOf(
  view: StudyView,
  card: CardRow,
  answered: ReadonlyMap<string, ReadonlySet<string>> | null,
): Set<CardStatus> {
  const state = view.states.get(card.id)?.state ?? 'new'
  const statuses = new Set<CardStatus>(state === 'relearning' ? ['learning', 'review'] : [state])
  const kind = dueKind(view, card)
  if (kind === 'review' || kind === 'learning') statuses.add('due')
  if (card.suspended) statuses.add('suspended')
  if (card.buriedUntil !== null && card.buriedUntil > view.now) statuses.add('buried')
  if (answered && buriedBySibling(answered, card)) statuses.add('buried')
  if (statuses.has('buried')) statuses.delete('due')
  if (card.flag !== null) statuses.add('flagged')
  return statuses
}

function parse(query: string): SearchNode {
  try {
    return parseSearch(query)
  } catch (error) {
    if (error instanceof SearchSyntaxError) throw new CommandError('invalidParams', error.message)
    throw error
  }
}

/** The search language (`@keiko/core` search: Anki's), as the AI and MCP clients are told it. */
export const searchQuery = z
  .string()
  .describe(
    "Anki's search syntax. Terms side by side are all required; or between two takes either (and binds tighter); - negates a term or a (group); \"a phrase\"; * any characters, _ one; case-insensitive. Plain words search the notes' text (w:word a whole word, re:regex, nc:text ignoring accents). Front:dog a field's whole value (Front:*dog* holding it, Front: empty, Front:_* not). tag:name (and its children; tag:none), deck:name (and its subdecks), preset:name, note:\"note type\", card:1 or card:Template, is:new|learn|review|due|suspended|buried|flagged, flag:0-7, prop:ivl|due|reps|lapses|ease|pos|s|d|r with < <= > >= = != (prop:due<=0 due or overdue; prop:pos a card's place in the new-card order, studied cards keeping theirs: numbered over the whole library, so a deck's start where earlier imports end, not 1; for a deck's first N, a bulk change's first takes them), added:7, rated:7 or rated:7:1 (1 Again … 4 Easy), introduced:7, resched:7, nid:, cid:, mid:, did: (ids, comma-separated). An empty query is every card.",
  )

/** Each note's type, by note id: what `note:`, `card:` and `mid:` terms read. */
async function noteTypesByNote(store: ReadTables) {
  const types = new Map((await allNoteTypes(store)).map((type) => [type.id, type]))
  const byNote = new Map<string, NoteTypeRow | (typeof builtInNoteTypes)[number]>()
  for (const note of await store.all('notes')) {
    const type = types.get(note.noteTypeId)
    if (type) byNote.set(note.id, type)
  }
  return byNote
}

/** A card's template, as `card:` reads it: its name and number (a cloze card's cloze number). */
function templateFor(type: Pick<NoteTypeRow, 'kind' | 'templates'>, slot: string) {
  const found = templateOf(type, slot)
  if (!found) return null
  return {
    name: found.template.name,
    ordinal: found.cloze ?? type.templates.indexOf(found.template) + 1,
  }
}

/** Each deck's preset's name, its own or the nearest parent's: what `preset:` reads. */
async function presetNames(store: ReadTables, view: StudyView) {
  const names = new Map(
    (await store.all('presets')).filter((p) => !p.deleted).map((p) => [p.id, p.name]),
  )
  return (deckId: string): string | null => {
    for (let deck = view.decks.get(deckId); deck; deck = view.decks.get(deck.parentId ?? '')) {
      if (deck.presetId) return names.get(deck.presetId) ?? null
    }
    return null
  }
}

const noFields: ReadonlyMap<string, string> = new Map()

/**
 * The view's cards that a query finds, newest first. What a card's matching needs is read only
 * when the query asks it: its note's text and fields, note types, presets, reviews, changes.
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
  const tree = parse(query)
  const kinds = new Set(searchTerms(tree).map((term) => term.kind))
  const recentKinds = new Set(
    searchTerms(tree).flatMap((term) => (term.kind === 'recent' ? [term.recent] : [])),
  )
  const types =
    kinds.has('note') || kinds.has('card') || kinds.has('ids') ? await noteTypesByNote(store) : null
  const presetOf = kinds.has('preset') ? await presetNames(store, view) : null
  const property = kinds.has('prop') ? properties(view) : null
  const recent = recentKinds.size > 0 ? await activity(store, view, recentKinds) : null
  const { buryRelated, timeZone, dayStart } = view.defaults
  const answered =
    kinds.has('is') && buryRelated ? await answeredToday(store, view.now, timeZone, dayStart) : null
  const matches: CardRow[] = []
  for (const card of view.cards) {
    const type = types?.get(card.noteId)
    const searchable: SearchableCard = {
      id: card.id,
      noteId: card.noteId,
      text: kinds.has('text') ? await contents.textOf(card) : '',
      tags: card.tags,
      deckPath: deckPath(view.decks, card.deckId),
      deckId: card.deckId,
      noteType: type?.name ?? '',
      noteTypeId: type?.id ?? '',
      fields: kinds.has('field') ? await contents.fieldsOf(card) : noFields,
      statuses: statusesOf(view, card, answered),
      flag: card.flag === null ? 0 : flagColors.indexOf(card.flag) + 1,
      ...(presetOf ? { preset: presetOf(card.deckId) } : {}),
      ...(type && kinds.has('card') ? { template: templateFor(type, card.slot) } : {}),
      ...(property ? { property: (name: SearchProperty) => property(card, name) } : {}),
      ...(recent ? { recent: recent(card) } : {}),
    }
    if (matchesSearch(searchable, tree)) matches.push(card)
  }
  return matches.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}

/**
 * A card's `prop:` numbers. `pos`: its place in the new-card order, 1 the first (`newPositions`),
 * studied cards included.
 * `ivl`, `due` (days from today), `ease`, `s`, `d` and `r` are a studied card's (the last three
 * FSRS's); `reps` and `lapses` every card's.
 */
function properties(view: StudyView) {
  let positions: ReadonlyMap<string, number> | null = null
  const positionOf = (cardId: string) =>
    (positions ??= newPositions(view.cards)).get(cardId) ?? null
  return (card: CardRow, name: SearchProperty): number | null => {
    const state = view.states.get(card.id) ?? null
    const studied = state !== null && state.state !== 'new'
    switch (name) {
      case 'pos':
        return positionOf(card.id)
      case 'ivl':
        return studied ? state.interval : null
      case 'due':
        return studied ? daysBetween(view.today, view.dayOf(state.due)) : null
      case 'reps':
        return state?.reps ?? 0
      case 'lapses':
        return state?.lapses ?? 0
      // SM-2's ease (2.5); FSRS's stability (days), difficulty from 0 to 1 as Anki shows it (its
      // 1–10 scaled), and the chance of recall now.
      case 'ease':
        return studied ? state.ease : null
      case 's':
        return studied ? state.stability : null
      case 'd':
        return studied && state.difficulty !== null ? (state.difficulty - 1) / 9 : null
      case 'r':
        return studied && state.stability !== null
          ? view.schedulerOf(card.deckId).retrievability(state, view.now)
          : null
    }
  }
}

/**
 * For `added:`, `rated:`, `introduced:` and `resched:` terms: whether a card had that activity
 * within so many study days (1 today). Answers are read for rated and introduced, changes for
 * resched (a due date set by hand, as Anki's "Set due date").
 */
async function activity(store: ReadTables, view: StudyView, kinds: ReadonlySet<RecentKind>) {
  const daysAgo = (at: number) => daysBetween(view.dayOf(at), view.today)
  const answers = new Map<string, { daysAgo: number; grade: number }[]>()
  if (kinds.has('rated') || kinds.has('introduced')) {
    for (const review of (await store.all('reviews')) as ReviewRow[]) {
      const list = answers.get(review.cardId) ?? []
      list.push({ daysAgo: daysAgo(review.at), grade: ratingOrder.indexOf(review.rating) + 1 })
      answers.set(review.cardId, list)
    }
  }
  const rescheduled = new Map<string, number>()
  if (kinds.has('resched')) {
    for (const change of await store.all('scheduleChanges')) {
      if (change.kind !== 'due') continue
      const ago = daysAgo(change.at)
      rescheduled.set(change.cardId, Math.min(ago, rescheduled.get(change.cardId) ?? ago))
    }
  }
  return (card: CardRow) =>
    (kind: RecentKind, days: number, grade?: 1 | 2 | 3 | 4): boolean => {
      switch (kind) {
        case 'added':
          return daysAgo(card.createdAt) < days
        case 'rated':
          return (answers.get(card.id) ?? []).some(
            (answer) => answer.daysAgo < days && (grade === undefined || answer.grade === grade),
          )
        case 'introduced': {
          const first = answers.get(card.id)?.reduce((most, a) => Math.max(most, a.daysAgo), -1)
          return first !== undefined && first >= 0 && first < days
        }
        case 'resched': {
          const ago = rescheduled.get(card.id)
          return ago !== undefined && ago < days
        }
      }
    }
}

/**
 * Each card's position, as Anki numbers new cards: 1, 2, 3… in the new-card order, a note's cards
 * made together sharing theirs (an imported card keeps its Anki position's order). Every card has
 * one, a studied card the place it had while new (Anki keeps it as the original position), so
 * studying doesn't renumber the rest and `prop:pos` finds studied cards too.
 */
export function newPositions(cards: readonly CardRow[]): Map<string, number> {
  // A note's cards made in one run share its first card's place in that run.
  const runs = new Map<string, number>()
  const runOf = (card: CardRow) => `${card.createdHlc}|${card.noteId}`
  for (const card of cards) {
    if (card.order) continue
    const run = runOf(card)
    runs.set(run, Math.min(card.createdPosition, runs.get(run) ?? card.createdPosition))
  }
  const keyOf = (card: CardRow) =>
    card.order
      ? newOrderKey(card.order.hlc, card.order.position)
      : newOrderKey(card.createdHlc, runs.get(runOf(card))!)
  const keys = [...new Set(cards.map(keyOf))].toSorted()
  const rank = new Map(keys.map((key, i) => [key, i + 1]))
  return new Map(cards.map((card) => [card.id, rank.get(keyOf(card))!]))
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
        `created (newest first by default), due (new cards last, by position), position (the new-card order, studied cards in the place they had while new), front (the note's text), deck, interval, lapses, field:<name> (a note field, e.g. field:Level; numbers inside the text compare by value, so L2 comes before L10; cards without it come last either way)${random ? ', or random (a shuffle)' : ''}.`,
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
  let positions: ReadonlyMap<string, number> | null = null
  const positionOf = (cardId: string) => (positions ??= newPositions(view.cards)).get(cardId)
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
        // New cards after studied ones, in their position's order, as Anki's due order.
        const s = state(card)
        if (s && s.state !== 'new') return view.dueOf(card.id)
        return 1e15 + (positionOf(card.id) ?? 0)
      }
      case 'position':
        return positionOf(card.id) ?? null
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
