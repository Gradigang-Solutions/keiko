import {
  daysBetween,
  fieldsByName,
  type FlagColor,
  isBuried,
  type CardRow,
  type StudyView,
  builtInNoteTypes,
  type NoteType,
  newPositions,
  templateOf,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type QueryContext } from '../define.ts'
import { aboveAnswer, FACE_TEXT, clip, faceText, LIST_TEXT } from '../ai/views.ts'
import { studyView } from '../review/queries.ts'
import { deckPath, entityId, noCard } from './lookup.ts'
import { currentItems } from '../proposal/commands.ts'
import { cardContents } from './render.ts'
import { asApplied, proposalParam, type ItemsOf } from './asApplied.ts'
import { searchCards, searchQuery, searchSort, sortCards } from './search.ts'

/** Every card, with what reading their faces and fields needs. */
export interface CardsRead {
  view: StudyView
  contentOf: ReturnType<typeof cardContents>
  positionOf: (cardId: string) => number | null
}

export async function readCards(ctx: QueryContext): Promise<CardsRead> {
  const view = await studyView(ctx, { allCards: true })
  let positions: ReadonlyMap<string, number> | null = null
  return {
    view,
    contentOf: cardContents(ctx.store, view.decks, ctx.renderer),
    positionOf: (cardId) => (positions ??= newPositions(view.cards)).get(cardId) ?? null,
  }
}

export function searchIn(
  ctx: QueryContext,
  read: CardsRead,
  query: string,
  proposalItems: ItemsOf = (proposal) => currentItems(ctx, proposal),
): Promise<CardRow[]> {
  return searchCards(ctx.store, read.view, read.contentOf, query, { proposalItems })
}

export interface CardSummary {
  id: string
  noteId: string
  noteTypeId: string
  noteTypeName: string
  slot: string
  slotName: string
  deckId: string
  deckName: string
  deckPath: string
  /** With `back` and `answer`, HTML to read as text: Markdown rendered, math as written. */
  front: string
  back: string
  above: string | null
  answer: string
  tags: string[]
  flag: FlagColor | null
  suspended: boolean
  buried: boolean
  createdAt: number
  state: 'new' | 'learning' | 'review' | 'relearning'
  due: number | null
  /** In study days, as the queue counts them (0: today, -3: three days overdue). */
  dueInDays: number | null
  /** Days. */
  interval: number
  reps: number
  lapses: number
  /** Null under SM-2 or before the first review. */
  stability: number | null
  difficulty: number | null
  /** Studied cards included; null from `card.get`. */
  position: number | null
}

function slotName(noteType: NoteType | null | undefined, slot: string): string {
  if (!noteType || noteType.kind === 'cloze') return slot
  return templateOf(noteType, slot)?.template.name ?? slot
}
export const dueInDays = (view: StudyView, due: number) => daysBetween(view.today, view.dayOf(due))

export async function summarize(card: CardRow, read: CardsRead): Promise<CardSummary> {
  const { view } = read
  const state = view.states.get(card.id) ?? null
  const { noteType, front, back, addedAbove, answer } = await read.contentOf(card)
  const due = state && state.state !== 'new' ? view.dueOf(card.id) : null
  return {
    id: card.id,
    noteId: card.noteId,
    noteTypeId: noteType?.id ?? '',
    noteTypeName: noteType?.name ?? '',
    slot: card.slot,
    slotName: slotName(noteType, card.slot),
    deckId: card.deckId,
    deckName: view.decks.get(card.deckId)?.name ?? '',
    deckPath: deckPath(view.decks, card.deckId),
    front,
    back,
    above: addedAbove,
    answer,
    tags: card.tags,
    flag: card.flag,
    suspended: card.suspended,
    buried: isBuried(card, view.now),
    createdAt: card.createdAt,
    state: state?.state ?? 'new',
    // With a cram session's hold, as the queue sees it.
    due,
    dueInDays: due === null ? null : dueInDays(view, due),
    interval: state?.interval ?? 0,
    reps: state?.reps ?? 0,
    lapses: state?.lapses ?? 0,
    stability: state?.stability ?? null,
    difficulty: state?.difficulty ?? null,
    position: read.positionOf(card.id),
  }
}

function cardForAi(card: CardSummary) {
  return {
    id: card.id,
    noteId: card.noteId,
    deck: card.deckPath,
    noteType: card.noteTypeName,
    noteTypeId: card.noteTypeId,
    card: card.slotName,
    tags: card.tags,
    state: card.state,
    due: card.due,
    interval: card.interval,
    lapses: card.lapses,
    reps: card.reps,
    difficulty: card.difficulty,
    stability: card.stability,
    position: card.position,
    flag: card.flag,
    suspended: card.suspended,
    buried: card.buried,
  }
}

function facesForAi(card: CardSummary, max: number) {
  const above = aboveAnswer(card.front, card.above)
  return {
    front: faceText(card.front, max),
    ...(above ? { aboveAnswer: clip(above, max) } : {}),
    answer: faceText(card.answer, max),
  }
}

const cardGet = defineQuery({
  id: 'card.get',
  title: 'Card',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    // Never the collection.
    const view = await studyView(ctx, { cardIds: [cardId] })
    const read: CardsRead = {
      view,
      contentOf: cardContents(ctx.store, view.decks, ctx.renderer),
      // A position counts over every card, which this read avoids.
      positionOf: () => null,
    }
    const card = view.cards.find((c) => c.id === cardId)
    if (!card) throw await noCard(ctx.store, cardId)
    const { note, noteType } = await read.contentOf(card)
    return {
      ...(await summarize(card, read)),
      fields: note && noteType ? fieldsByName(noteType, note.fields) : {},
    }
  },
  forAi: (card) => {
    const { position: _position, ...shown } = cardForAi(card)
    return {
      ...shown,
      ...facesForAi(card, FACE_TEXT),
      fields: card.fields,
    }
  },
})

const SEARCH_PAGE = { cards: 500, ids: 5000 }

const FIELD_TEXT = 200

const cardSearch = defineQuery({
  id: 'card.search',
  title: 'Search cards',
  schema: z
    .object({
      query: searchQuery,
      proposalId: proposalParam,
      limit: z.number().int().min(1).max(SEARCH_PAGE.ids).optional(),
      cursor: z.string().regex(/^\d+$/).optional(),
      sort: searchSort.optional(),
      idsOnly: z
        .boolean()
        .optional()
        .describe(
          `The cards' ids alone, up to ${SEARCH_PAGE.ids} a page (else ${SEARCH_PAGE.cards}).`,
        ),
      notes: z
        .boolean()
        .optional()
        .describe(
          "One card per note: each note's first card in the order, and total counts notes.",
        ),
      fields: z
        .array(z.string().min(1))
        .min(1)
        .max(10)
        .optional()
        .describe(
          `Each card's id, note id, note type id, state and position and these note fields alone (tags too, as "tags": its tags, space-separated, empty when none), by name as its note type has them (noteType_get lists them), as written ("cut", when there, gives the whole length of each field cut to its first ${FIELD_TEXT} characters): up to ${SEARCH_PAGE.ids} a page. To count cards by a field's value, card_groups_count is cheaper.`,
        ),
    })
    .refine((p) => p.idsOnly === undefined || p.fields === undefined, {
      message: 'Use either idsOnly or fields',
    })
    .refine(
      (p) => p.idsOnly === true || p.fields !== undefined || (p.limit ?? 0) <= SEARCH_PAGE.cards,
      {
        message: `limit is at most ${SEARCH_PAGE.cards}, or ${SEARCH_PAGE.ids} with idsOnly or fields`,
      },
    ),
  run: (params, given) =>
    asApplied(given, params, async (ctx, itemsOf) => {
      const { query, limit = 50, cursor, sort, idsOnly = false, fields, notes = false } = params
      const read = await readCards(ctx)
      const found = await searchIn(ctx, read, query, itemsOf)
      const sorted = sort
        ? await sortCards(read.view, read.contentOf, found, [sort].flat(), {
            tieBreak: (a, b) => (a.id < b.id ? -1 : 1),
          })
        : found
      const seen = new Set<string>()
      const matches = notes
        ? sorted.filter((card) => !seen.has(card.noteId) && seen.add(card.noteId))
        : sorted
      const offset = cursor ? Number(cursor) : 0
      const page = matches.slice(offset, offset + limit)
      const shape: 'cards' | 'ids' | 'fields' = fields ? 'fields' : idsOnly ? 'ids' : 'cards'
      return {
        shape,
        cards:
          shape === 'cards' ? await Promise.all(page.map((card) => summarize(card, read))) : [],
        cardIds: page.map((card) => card.id),
        values: fields
          ? await Promise.all(page.map((card) => fieldValues(card, fields, read)))
          : [],
        total: matches.length,
        nextCursor: offset + limit < matches.length ? String(offset + limit) : null,
      }
    }),
  forAi: ({ shape, cards, cardIds, values, total, nextCursor }, actor) =>
    shape === 'ids'
      ? { cardIds, total, nextCursor }
      : shape === 'fields'
        ? {
            cards: values.map(({ cardId, fields, ...rest }) => ({
              id: cardId,
              ...rest,
              ...(actor === 'ai' ? cutFields(fields) : { fields }),
            })),
            total,
            nextCursor,
          }
        : {
            cards: cards.map((card) => ({
              ...cardForAi(card),
              ...facesForAi(card, LIST_TEXT),
            })),
            total,
            nextCursor,
          },
})

/** The cut mark stays out of the value, which could be written back. */
function cutFields(fields: Record<string, string>) {
  const long = Object.entries(fields).filter(([, value]) => value.length > FIELD_TEXT)
  return {
    fields: Object.fromEntries(
      Object.entries(fields).map(([name, value]) => [name, value.slice(0, FIELD_TEXT)]),
    ),
    ...(long.length > 0
      ? { cut: Object.fromEntries(long.map(([name, value]) => [name, value.length])) }
      : {}),
  }
}

async function fieldValues(card: CardRow, fields: readonly string[], read: CardsRead) {
  const own = await read.contentOf.sourcesOf(card)
  const picked: Record<string, string> = {}
  for (const name of fields) {
    const value = own.get(name.toLowerCase())
    if (value !== undefined) picked[name] = value
    // Tags as Anki's browser shows them, unless a note type has a field of that name.
    else if (name.toLowerCase() === 'tags') picked[name] = card.tags.join(' ')
  }
  return {
    cardId: card.id,
    noteId: card.noteId,
    state: read.view.states.get(card.id)?.state ?? 'new',
    noteTypeId: (await read.contentOf(card)).noteType?.id ?? null,
    position: read.positionOf(card.id),
    fields: picked,
  }
}

const cardCount = defineQuery({
  id: 'card.count',
  title: 'Count cards',
  schema: z.object({
    query: searchQuery,
    proposalId: proposalParam,
    notes: z.boolean().optional().describe('Count the notes the cards belong to instead.'),
  }),
  run: ({ query, proposalId, notes = false }, given) =>
    asApplied(given, { query, proposalId }, async (ctx, itemsOf) => {
      const found = await searchIn(ctx, await readCards(ctx), query, itemsOf)
      return notes ? new Set(found.map((card) => card.noteId)).size : found.length
    }),
})

const GROUPS_LISTED = 100

const cardGroupsCount = defineQuery({
  id: 'card.groups.count',
  title: 'Count cards by group',
  schema: z.object({
    query: searchQuery,
    proposalId: proposalParam,
    groupBy: z
      .union([
        z.enum(['deck', 'state', 'flag', 'tag']),
        z.templateLiteral(['field:', z.string().min(1)]),
      ])
      .describe(
        `What the found cards are counted by: their deck (its path), state (new, learning, review; suspended cards by their state), flag, tag (a card counts under each of its tags; none: null), or a note field's value (field:Level; empty or missing: null). The ${GROUPS_LISTED} largest groups are listed, the others counted together.`,
      ),
  }),
  run: ({ query, proposalId, groupBy }, given) =>
    asApplied(given, { query, proposalId }, async (ctx, itemsOf) => {
      const read = await readCards(ctx)
      const found = await searchIn(ctx, read, query, itemsOf)
      const field = groupBy.startsWith('field:') ? groupBy.slice(6).toLowerCase() : null
      const counts = new Map<string | null, number>()
      const add = (value: string | null) => counts.set(value, (counts.get(value) ?? 0) + 1)
      for (const card of found) {
        if (field !== null) {
          const value = (await read.contentOf.fieldsOf(card)).get(field)?.trim()
          add(value ? clip(value, FIELD_TEXT) : null)
        } else if (groupBy === 'deck') add(deckPath(read.view.decks, card.deckId))
        else if (groupBy === 'state') {
          const state = read.view.states.get(card.id)?.state ?? 'new'
          add(state === 'relearning' ? 'learning' : state)
        } else if (groupBy === 'flag') add(card.flag)
        else if (card.tags.length === 0) add(null)
        else for (const tag of card.tags) add(tag)
      }
      const groups = [...counts]
        .map(([value, cards]) => ({ value, cards }))
        .toSorted((a, b) => b.cards - a.cards || String(a.value).localeCompare(String(b.value)))
      const rest = groups.slice(GROUPS_LISTED)
      return {
        total: found.length,
        groups: groups.slice(0, GROUPS_LISTED),
        others:
          rest.length > 0
            ? { groups: rest.length, cards: rest.reduce((n, g) => n + g.cards, 0) }
            : null,
      }
    }),
})

const faceNoteTypes = new Map(builtInNoteTypes.map((type) => [type.id, type]))

// A deleted note type too, so a card still shows.
const cardFaceGet = defineQuery({
  id: 'card.face.get',
  title: 'Card faces',
  schema: z.object({ cardId: entityId }),
  ai: 'never',
  async run({ cardId }, ctx) {
    const card = await ctx.store.get('cards', cardId)
    const note = card ? await ctx.store.get('notes', card.noteId) : undefined
    if (!card || !note) return null
    const builtIn = faceNoteTypes.get(note.noteTypeId)
    const row = builtIn ? undefined : await ctx.store.get('noteTypes', note.noteTypeId)
    const noteType: NoteType | undefined = builtIn ?? (row ? { ...row, builtIn: false } : undefined)
    if (!noteType) return null
    const decks = new Map((await ctx.store.all('decks')).map((deck) => [deck.id, deck]))
    return { card, note, noteType, deckPath: deckPath(decks, card.deckId) }
  },
})

// Deleted ones too: what a selection acts on.
const cardList = defineQuery({
  id: 'card.list',
  title: 'Cards by id',
  schema: z.object({
    cardIds: z.array(entityId).optional(),
    noteIds: z.array(entityId).max(1000).optional(),
  }),
  ai: 'never',
  async run({ cardIds = [], noteIds = [] }, ctx) {
    const ofNotes: CardRow[] = []
    for (const noteId of noteIds) {
      for (const card of await ctx.store.where('cards', 'noteId', noteId)) {
        if (!card.deleted) ofNotes.push(card)
      }
    }
    const rows = noteIds.length > 0 ? ofNotes : await ctx.store.getMany('cards', cardIds)
    const notes = new Map(
      (
        await ctx.store.getMany('notes', [
          ...new Set(rows.flatMap((card) => (card ? [card.noteId] : []))),
        ])
      ).flatMap((note) => (note ? [[note.id, note.noteTypeId] as const] : [])),
    )
    return rows.map((card) =>
      card
        ? {
            id: card.id,
            noteId: card.noteId,
            noteTypeId: notes.get(card.noteId) ?? null,
            deckId: card.deckId,
            suspended: card.suspended,
            buried: isBuried(card, ctx.now),
            flag: card.flag,
            deleted: card.deleted,
          }
        : null,
    )
  },
})

export const queries = [
  cardGet,
  cardSearch,
  cardCount,
  cardGroupsCount,
  cardFaceGet,
  cardList,
] as const
