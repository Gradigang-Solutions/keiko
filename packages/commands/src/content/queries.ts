import {
  DAY_MS,
  MATURE_DAYS,
  daysBetween,
  dueKind,
  fieldsByName,
  type FlagColor,
  isBuried,
  isStatusTag,
  isWithinTopic,
  scheduleAvailability,
  type MaterialKind,
  nextStudyDayStart,
  topicName,
  topicPathsOf,
  type CardRow,
  type DeckRow,
  type DeckSettings,
  type StudyView,
  type Topic,
  builtInNoteTypes,
  type NoteType,
  newPositions,
  templateOf,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, topicOrders, type QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { FACE_TEXT, clip, faceText, firstRows, LIST_TEXT } from '../ai/views.ts'
import {
  asksPage,
  asPage,
  compareIds,
  compareText,
  isPage,
  pageOf,
  pageParams,
  type Page,
  type PageOrder,
} from '../paging.ts'
import { studyView } from '../review/queries.ts'
import { masteryAt, masteryOf } from '../stats/queries.ts'
import {
  deckPath,
  deckSubtree,
  entityId,
  liveDecks,
  noCard,
  requireTopic,
  noteTypeOf,
  topicsIndex,
  unusedTopics,
} from './lookup.ts'
import { currentItems } from '../proposal/commands.ts'
import { cardContents } from './render.ts'
import { searchCards, searchQuery, searchSort, sortCards } from './search.ts'

type MaterialCounts = Record<MaterialKind, number>

interface Content {
  cards: readonly CardRow[]
  decks: ReadonlyMap<string, DeckRow>
  topics: Topic[]
  view: StudyView
  /** Live material per topic id, by kind. */
  materials: ReadonlyMap<string, MaterialCounts>
  /** A card's note, note type and faces; `textOf` its note's text alone. */
  contentOf: ReturnType<typeof cardContents>
  /** Each card's position (`newPositions`), worked out once it's asked. */
  positionOf: (cardId: string) => number | null
}

/** Every card and what's shown of them, with their schedules: no reviews. */
async function load(ctx: QueryContext): Promise<Content> {
  const view = await studyView(ctx, { allCards: true })
  const { topics, byId } = await topicsIndex(ctx.store)
  return {
    cards: view.cards,
    decks: view.decks,
    topics,
    view,
    materials: await materialCounts(ctx, byId),
    contentOf: cardContents(ctx.store, view.decks),
    positionOf: lazyPositions(view.cards),
  }
}

/** Cards' positions, worked out the first time one is asked. */
function lazyPositions(cards: readonly CardRow[]) {
  let positions: ReadonlyMap<string, number> | null = null
  return (cardId: string) => (positions ??= newPositions(cards)).get(cardId) ?? null
}

/** Live material per topic id (material in any of a topic's rows is its), by kind. */
async function materialCounts(
  ctx: QueryContext,
  topicsById: ReadonlyMap<string, Topic>,
): Promise<Map<string, MaterialCounts>> {
  const materials = new Map<string, MaterialCounts>()
  for (const m of await ctx.store.all('materials')) {
    if (m.deleted) continue
    const topicId = topicsById.get(m.topicId)?.id ?? m.topicId
    const counts = materials.get(topicId) ?? { document: 0, note: 0, link: 0, image: 0 }
    counts[m.kind] += 1
    materials.set(topicId, counts)
  }
  return materials
}

/** What a topic's cards add up to, its subtopics' included. */
interface TopicFigures {
  cards: number
  /** Review and learning cards due today, daily limits aside (as `dueToday`). */
  due: number
  /** The cards' probability of recall now, summed (`masteryOf` is its mean). */
  recall: number
  decks: Set<string>
  /** The latest review of one of its cards (ms), or null. */
  lastStudied: number | null
}

const noFigures = (): TopicFigures => ({
  cards: 0,
  due: 0,
  recall: 0,
  decks: new Set(),
  lastStudied: null,
})

/** 0–100, as `masteryOf`. */
const masteryFrom = (figures: TopicFigures) =>
  figures.cards === 0 ? 0 : Math.round((100 * figures.recall) / figures.cards)

/**
 * Every topic path's figures, from the schedules alone: a card's row has its deck, its state, its
 * last review and each topic path its tags reach, so neither the cards nor their reviews are read.
 * Also the topic paths each deck's own cards reach (`deckTopics`).
 */
async function topicFigures(ctx: QueryContext) {
  // The decks' schedulers and the study day; no card.
  const view = await studyView(ctx, {})
  const figures = new Map<string, TopicFigures>()
  const deckTopics = new Map<string, Set<string>>()
  for (const row of await ctx.store.all('schedules')) {
    // A deleted card keeps its row (its history still counts) but is in no topic.
    if (row.counted === null) continue
    const paths = deckTopics.get(row.deckId) ?? new Set()
    for (const path of row.topics) paths.add(path)
    deckTopics.set(row.deckId, paths)
    const state = row.state
    const studied = state !== null && state.state !== 'new'
    const recall = studied ? view.schedulerOf(row.deckId).retrievability(state, view.now) : 0
    // Due today as the queue counts it (review and learning; suspended and buried cards aren't).
    const kind = scheduleAvailability(row, view).dueKind
    const due = kind === 'review' || kind === 'learning'
    for (const path of row.topics) {
      let topic = figures.get(path)
      if (!topic) figures.set(path, (topic = noFigures()))
      topic.cards += 1
      topic.recall += recall
      topic.decks.add(row.deckId)
      if (due) topic.due += 1
      if (row.recency !== null)
        topic.lastStudied = Math.max(topic.lastStudied ?? -Infinity, -row.recency)
    }
  }
  return { figures, deckTopics }
}

/** The cards of `content` that `query` finds, newest first (`proposal:` by a dry run now). */
function search(ctx: QueryContext, content: Content, query: string): Promise<CardRow[]> {
  return searchCards(ctx.store, content.view, content.contentOf, query, {
    proposalItems: (proposal) => currentItems(ctx, proposal),
  })
}

export interface CardSummary {
  id: string
  noteId: string
  noteTypeId: string
  noteTypeName: string
  /** Which card of its note: a template id, or `c1`, `c2`… for a cloze deletion. */
  slot: string
  /** The same, as `card:` takes it: its template's name, or `c1`, `c2`… for a cloze deletion. */
  slotName: string
  deckId: string
  deckName: string
  /** Its deck's full path (`Japanese::Core 2k/6k`), as `deck:` takes it. */
  deckPath: string
  /**
   * Its question, its whole back and its answer (below the back's answer line, or the whole
   * back), as HTML to read as text: fields' Markdown rendered, its math as written.
   */
  front: string
  back: string
  answer: string
  /** Its note's tags. */
  tags: string[]
  flag: FlagColor | null
  suspended: boolean
  buried: boolean
  createdAt: number
  state: 'new' | 'learning' | 'review' | 'relearning'
  /** Null for a new card. */
  due: number | null
  /**
   * Study days from today to the day it's due (0: today, 1: tomorrow, -3: three days overdue),
   * as the queue counts days; null for a new card.
   */
  dueInDays: number | null
  /** Days. */
  interval: number
  reps: number
  lapses: number
  /** FSRS memory state (null under SM-2 or before the first review). */
  stability: number | null
  difficulty: number | null
  /** Its place in the new-card order (`prop:pos`), studied cards included; null from `card.get`. */
  position: number | null
}

/** Which card of its note `slot` is, by name: its template's, or a cloze deletion's (`c1`). */
function slotName(noteType: NoteType | null | undefined, slot: string): string {
  if (!noteType || noteType.kind === 'cloze') return slot
  return templateOf(noteType, slot)?.template.name ?? slot
}
/** Study days from today to the one `due` falls in (negative: overdue). */
export const dueInDays = (view: StudyView, due: number) => daysBetween(view.today, view.dayOf(due))

async function summarize(card: CardRow, content: Content): Promise<CardSummary> {
  const now = content.view.now
  const state = content.view.states.get(card.id) ?? null
  const { noteType, front, back, answer } = await content.contentOf(card)
  const due = state && state.state !== 'new' ? content.view.dueOf(card.id) : null
  return {
    id: card.id,
    noteId: card.noteId,
    noteTypeId: noteType?.id ?? '',
    noteTypeName: noteType?.name ?? '',
    slot: card.slot,
    slotName: slotName(noteType, card.slot),
    deckId: card.deckId,
    deckName: content.decks.get(card.deckId)?.name ?? '',
    deckPath: deckPath(content.decks, card.deckId),
    front,
    back,
    answer,
    tags: card.tags,
    flag: card.flag,
    suspended: card.suspended,
    buried: isBuried(card, now),
    createdAt: card.createdAt,
    state: state?.state ?? 'new',
    // With a cram session's hold, as the queue sees it.
    due,
    dueInDays: due === null ? null : dueInDays(content.view, due),
    interval: state?.interval ?? 0,
    reps: state?.reps ?? 0,
    lapses: state?.lapses ?? 0,
    stability: state?.stability ?? null,
    difficulty: state?.difficulty ?? null,
    position: content.positionOf(card.id),
  }
}

/** A card as the AI reads it: what it acts on and decides by, the screens' presentation aside. */
function cardForAi(card: CardSummary) {
  return {
    id: card.id,
    noteId: card.noteId,
    deck: card.deckPath,
    noteType: card.noteTypeName,
    noteTypeId: card.noteTypeId,
    // Which card of its note: its template's name, or `c1`… for a cloze deletion.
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

const cardsTaggedWithin = (cards: readonly CardRow[], path: string) =>
  cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, path)))

const noMaterial: MaterialCounts = { document: 0, note: 0, link: 0, image: 0 }
const materialTotal = (counts: MaterialCounts | undefined) =>
  counts ? counts.document + counts.note + counts.link + counts.image : 0

/** Cards due today among `cards` (review and learning; daily limits aside). */
const dueToday = (view: StudyView, cards: readonly CardRow[]) =>
  cards.filter((card) => {
    const kind = dueKind(view, card)
    return kind === 'review' || kind === 'learning'
  }).length

export const cardGet = defineQuery({
  id: 'card.get',
  title: 'Card',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    // This card, its schedule and its reviews: never the collection.
    const view = await studyView(ctx, { cardIds: [cardId] })
    const content: Content = {
      cards: view.cards,
      decks: view.decks,
      topics: [],
      view,
      materials: new Map(),
      contentOf: cardContents(ctx.store, view.decks),
      // A position is counted over every card, which this read keeps away from: card.search says it.
      positionOf: () => null,
    }
    const card = content.cards.find((c) => c.id === cardId)
    if (!card) throw await noCard(ctx.store, cardId)
    const { note, noteType } = await content.contentOf(card)
    return {
      ...(await summarize(card, content)),
      deckPath: deckPath(content.decks, card.deckId),
      /** The note's values by field name, for the editor. */
      fields: note && noteType ? fieldsByName(noteType, note.fields) : {},
    }
  },
  /**
   * The card's ids, deck and state, its faces as plain text, and its note's fields as written
   * (Markdown, or an imported field's HTML: noteType_get says which), for an edit to start from.
   * No position: this read doesn't count one (card_search does).
   */
  forAi: (card) => {
    const { position: _position, ...shown } = cardForAi(card)
    return {
      ...shown,
      front: faceText(card.front, FACE_TEXT),
      answer: faceText(card.answer, FACE_TEXT),
      fields: card.fields,
    }
  },
})

/** The most cards a page of `card.search` holds: summaries, or ids (and fields) alone. */
const SEARCH_PAGE = { cards: 500, ids: 5000 }

/** How much of a field's value a field read gives (`card.search`'s `fields`, a group's value). */
const FIELD_TEXT = 200

export const cardSearch = defineQuery({
  id: 'card.search',
  title: 'Search cards',
  schema: z
    .object({
      query: searchQuery,
      limit: z.number().int().min(1).max(SEARCH_PAGE.ids).optional(),
      /** Opaque; pass back `nextCursor`. */
      cursor: z.string().regex(/^\d+$/).optional(),
      /** How the matches are ordered; newest first by default. */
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
          `Each card's id, note id, note type id, state and position and these note fields alone (tags too, as "tags": its tags, space-separated, empty when none), by name as its note type has them (noteType_get lists them), as written but for their first ${FIELD_TEXT} characters alone ("cut" gives the whole length of each field cut): up to ${SEARCH_PAGE.ids} a page. To count cards by a field's value, card_groups_count is cheaper.`,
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
  async run({ query, limit = 50, cursor, sort, idsOnly = false, fields, notes = false }, ctx) {
    const content = await load(ctx)
    const found = await search(ctx, content, query)
    const sorted = sort
      ? await sortCards(content.view, content.contentOf, found, [sort].flat(), {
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
      /** Empty with `idsOnly` or `fields`. */
      cards:
        shape === 'cards' ? await Promise.all(page.map((card) => summarize(card, content))) : [],
      cardIds: page.map((card) => card.id),
      /** With `fields`: each card's values of them, by the names asked (a field it lacks left out). */
      values: fields
        ? await Promise.all(
            page.map(async (card) => {
              const own = await content.contentOf.fieldsOf(card)
              const picked: Record<string, string> = {}
              // Each field cut short, by its whole length: the mark kept out of the value, which
              // could be written back.
              const cut: Record<string, number> = {}
              for (const name of fields) {
                const value = own.get(name.toLowerCase())?.trim()
                if (value !== undefined) {
                  picked[name] = value.slice(0, FIELD_TEXT)
                  if (value.length > FIELD_TEXT) cut[name] = value.length
                }
                // Tags as Anki's browser shows them, unless a note type has a field of that name.
                else if (name.toLowerCase() === 'tags') picked[name] = card.tags.join(' ')
              }
              const state = content.view.states.get(card.id)?.state ?? 'new'
              return {
                cardId: card.id,
                noteId: card.noteId,
                state,
                noteTypeId: (await content.contentOf(card)).noteType?.id ?? null,
                // Its place in the new-card order, studied cards included.
                position: content.positionOf(card.id),
                fields: picked,
                cut,
              }
            }),
          )
        : [],
      total: matches.length,
      nextCursor: offset + limit < matches.length ? String(offset + limit) : null,
    }
  },
  /**
   * Each card's ids, deck and note type, its faces as plain text (cut), topics and state; with
   * `idsOnly` the ids alone, with `fields` each card's id and those fields.
   */
  forAi: ({ shape, cards, cardIds, values, total, nextCursor }) =>
    shape === 'ids'
      ? { cardIds, total, nextCursor }
      : shape === 'fields'
        ? // Each card's id as `id`, as the other shapes give it.
          {
            cards: values.map(({ cardId, cut, ...rest }) => ({
              id: cardId,
              ...rest,
              // Only when a field was cut short.
              ...(Object.keys(cut).length > 0 ? { cut } : {}),
            })),
            total,
            nextCursor,
          }
        : {
            cards: cards.map((card) => ({
              ...cardForAi(card),
              front: faceText(card.front, LIST_TEXT),
              answer: faceText(card.answer, LIST_TEXT),
            })),
            total,
            nextCursor,
          },
})

export const cardCount = defineQuery({
  id: 'card.count',
  title: 'Count cards',
  schema: z.object({
    query: searchQuery,
    notes: z.boolean().optional().describe('Count the notes the cards belong to instead.'),
  }),
  async run({ query, notes = false }, ctx) {
    const found = await search(ctx, await load(ctx), query)
    return notes ? new Set(found.map((card) => card.noteId)).size : found.length
  },
})

/** The most groups `card.groups.count` lists; the rest are counted together. */
const GROUPS_LISTED = 100

export const cardGroupsCount = defineQuery({
  id: 'card.groups.count',
  title: 'Count cards by group',
  schema: z.object({
    query: searchQuery,
    groupBy: z
      .union([
        z.enum(['deck', 'state', 'flag', 'tag']),
        z.templateLiteral(['field:', z.string().min(1)]),
      ])
      .describe(
        `What the found cards are counted by: their deck (its path), state (new, learning, review; suspended cards by their state), flag, tag (a card counts under each of its tags; none: null), or a note field's value (field:Level; empty or missing: null). The ${GROUPS_LISTED} largest groups are listed, the others counted together.`,
      ),
  }),
  async run({ query, groupBy }, ctx) {
    const content = await load(ctx)
    const found = await search(ctx, content, query)
    const field = groupBy.startsWith('field:') ? groupBy.slice(6).toLowerCase() : null
    const counts = new Map<string | null, number>()
    const add = (value: string | null) => counts.set(value, (counts.get(value) ?? 0) + 1)
    for (const card of found) {
      if (field !== null) {
        const value = (await content.contentOf.fieldsOf(card)).get(field)?.trim()
        add(value ? clip(value, FIELD_TEXT) : null)
      } else if (groupBy === 'deck') add(deckPath(content.decks, card.deckId))
      else if (groupBy === 'state') {
        const state = content.view.states.get(card.id)?.state ?? 'new'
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
      /** The cards the query found. */
      total: found.length,
      groups: groups.slice(0, GROUPS_LISTED),
      /** The groups past the largest listed, and their cards. */
      others:
        rest.length > 0
          ? { groups: rest.length, cards: rest.reduce((n, g) => n + g.cards, 0) }
          : null,
    }
  },
})

export interface DeckNode {
  id: string
  name: string
  color: DeckRow['color']
  path: string
  /** The preset it uses (a live one), or null. */
  presetId: string | null
  /** Every figure includes its subdecks, as in Anki. Its cards, suspended ones included. */
  total: number
  /** New cards that can be studied (not suspended), whatever today's limit. */
  new: number
  /** Learning cards due today, whatever today's limit. */
  learning: number
  /** Review cards due today (learning ones aside), whatever today's limit. */
  due: number
  /** Share of its cards that are mature (`isMature`), 0–1. */
  matureShare: number
  /** Topic paths its cards reach (a parent topic counts; status tags don't). */
  topics: number
  lastStudied: number | null
  children: DeckNode[]
}

/** Ids of the presets that aren't deleted. */
async function livePresetIds(ctx: QueryContext): Promise<Set<string>> {
  return new Set(
    (await ctx.store.all('presets')).filter((p) => !p.deleted).map((preset) => preset.id),
  )
}

/** Decks by name, then id. */
const deckOrder = (rootId: string | undefined): PageOrder<DeckRow> => ({
  compare: (a, b) => compareText(a.name, b.name) || compareIds(a.id, b.id),
  key: ({ id, name }) => ({ id, name }),
  scope: `deck.list:${rootId ?? ''}`,
})

export const deckList = defineQuery({
  id: 'deck.list',
  title: 'Decks',
  schema: z
    .object({
      rootId: entityId
        .optional()
        .describe('One deck alone, with its subdecks: a deck_list result cut short reads on here.'),
      ...pageParams('top-level decks (each with its subdecks)'),
    })
    .optional(),
  async run(params = {}, ctx): Promise<DeckNode[] | Page<'decks', DeckNode>> {
    // From the per-deck counts and the schedules' indexes: never every card or review.
    const decks = await liveDecks(ctx.store)
    const byId = new Map(decks.map((deck) => [deck.id, deck]))
    const live = await livePresetIds(ctx)
    const dayEnd = nextStudyDayStart(
      ctx.now,
      ctx.timeZone,
      await ctx.settings.get('general.dayStart'),
    )
    /** Cards due by the end of the study day in an index, buried ones left out. */
    const dueIn = async (deckId: string, index: 'deckReview' | 'deckLearning') => {
      const due = await ctx.store.range('schedules', index, { prefix: deckId, to: dayEnd })
      const cards = await ctx.store.getMany(
        'cards',
        due.map((row) => row.id),
      )
      return cards.filter((card) => card && !isBuried(card, ctx.now)).length
    }
    /** Each deck's mature cards and tags, subdecks included: what a parent sums up. */
    const below = new Map<string, { mature: number; tags: Set<string> }>()
    const node = async (deck: DeckRow): Promise<DeckNode> => {
      const children = await Promise.all(
        decks
          .filter((d) => d.parentId === deck.id)
          .toSorted((a, b) => a.name.localeCompare(b.name))
          .map(node),
      )
      const own = await ctx.store.get('deckCounts', deck.id)
      const sum = (pick: (child: DeckNode) => number) => children.reduce((n, c) => n + pick(c), 0)
      const total = (own?.cards ?? 0) + sum((c) => c.total)
      const mature = (own?.mature ?? 0) + sum((c) => below.get(c.id)!.mature)
      const tags = new Set(Object.keys(own?.tags ?? {}))
      for (const child of children) for (const tag of below.get(child.id)!.tags) tags.add(tag)
      below.set(deck.id, { mature, tags })
      const [recent] = await ctx.store.range('schedules', 'deckRecent', {
        prefix: deck.id,
        limit: 1,
      })
      let lastStudied = recent?.recency != null ? -recent.recency : -Infinity
      for (const child of children)
        lastStudied = Math.max(lastStudied, child.lastStudied ?? -Infinity)
      return {
        id: deck.id,
        name: deck.name,
        color: deck.color,
        path: deckPath(byId, deck.id),
        presetId: deck.presetId && live.has(deck.presetId) ? deck.presetId : null,
        total,
        new: (own?.new ?? 0) + sum((c) => c.new),
        learning: (await dueIn(deck.id, 'deckLearning')) + sum((c) => c.learning),
        due: (await dueIn(deck.id, 'deckReview')) + sum((c) => c.due),
        matureShare: total ? mature / total : 0,
        topics: topicPathsOf(tags).length,
        lastStudied: Number.isFinite(lastStudied) ? lastStudied : null,
        children,
      }
    }
    // The tree's top: the decks without a parent, or the one deck asked for. A page is of these,
    // each whole with its subdecks.
    const { rootId } = params
    const root = rootId === undefined ? undefined : byId.get(rootId)
    if (rootId !== undefined && !root) throw new CommandError('notFound', `No deck ${rootId}`)
    const top = root ? [root] : decks.filter((deck) => deck.parentId === null)
    const order = deckOrder(rootId)
    if (!asksPage(params)) return Promise.all(top.toSorted(order.compare).map(node))
    const { rows, paging } = pageOf(top, order, params)
    return asPage('decks', await Promise.all(rows.map(node)), paging)
  },
  /**
   * Every deck, subdecks included (each after its parent), with its id and path and its counts,
   * each including its subdecks: `new` the new cards not suspended, `learning` and `due` (review
   * cards) due today, all whatever today's limits (`review.queue.get` has what they allow),
   * `matureShare` 0–1, `topics` the topic paths its cards reach. A page lists its top-level decks
   * so, `total` counting the top-level decks.
   */
  forAi: (result) => {
    const flat = (nodes: readonly DeckNode[]): DeckNode[] =>
      nodes.flatMap((deck) => [deck, ...flat(deck.children)])
    const rows = (nodes: readonly DeckNode[]) =>
      flat(nodes).map(({ id, path, total, new: fresh, learning, due, matureShare, topics }) => ({
        id,
        path,
        cards: total,
        new: fresh,
        learning,
        due,
        matureShare: Math.round(matureShare * 100) / 100,
        topics,
      }))
    return isPage(result)
      ? { decks: rows(result.decks), total: result.total, nextCursor: result.nextCursor }
      : rows(result)
  },
})

export const deckGet = defineQuery({
  id: 'deck.get',
  title: 'Deck',
  schema: z.object({ deckId: entityId }),
  async run({ deckId }, ctx) {
    const content = await load(ctx)
    const deck = content.decks.get(deckId)
    if (!deck) throw new CommandError('notFound', `No deck ${deckId}`)
    // Its figures include its subdecks, as `deck.list`'s do.
    const inTree = new Set(deckSubtree([...content.decks.values()], deckId).map((d) => d.id))
    const cards = content.cards.filter((card) => inTree.has(card.deckId))
    // Every topic path its cards reach, and the topics they're tagged with (status tags aside).
    const reached = new Set<string>()
    const byTopic = new Map<string, number>()
    for (const card of cards) {
      for (const path of topicPathsOf(card.tags)) reached.add(path)
      for (const tag of card.tags)
        if (!isStatusTag(tag)) byTopic.set(tag, (byTopic.get(tag) ?? 0) + 1)
    }
    // The note types its cards' notes use, with how many of its notes each has.
    const noteIds = [...new Set(cards.map((card) => card.noteId))]
    const byNoteType = new Map<string, number>()
    for (const note of await ctx.store.getMany('notes', noteIds)) {
      if (!note || note.deleted) continue
      byNoteType.set(note.noteTypeId, (byNoteType.get(note.noteTypeId) ?? 0) + 1)
    }
    const noteTypes = await Promise.all(
      [...byNoteType].map(async ([noteTypeId, notes]) => {
        const type = await noteTypeOf(ctx.store, noteTypeId)
        return type && { id: type.id, name: type.name, builtIn: type.builtIn, notes }
      }),
    )
    return {
      id: deck.id,
      name: deck.name,
      color: deck.color,
      parentId: deck.parentId,
      path: deckPath(content.decks, deck.id),
      /** The preset it uses (a live one; a deleted one's id never shows), or null. */
      presetId:
        deck.presetId && (await livePresetIds(ctx)).has(deck.presetId) ? deck.presetId : null,
      settings: deck.settings satisfies DeckSettings,
      /**
       * What the deck actually uses: its overrides, then its preset or its parent (when
       * inheriting), then the Review settings.
       */
      effective: content.view.settingsOf(deck.id),
      createdAt: deck.createdAt,
      /** Its cards, subdecks included (as its notes, topics and note types). */
      total: cards.length,
      notes: noteTypes.reduce((n, type) => n + (type?.notes ?? 0), 0),
      /** Topic paths its cards reach (a parent topic counts; status tags don't): `topic.list`'s. */
      topics: reached.size,
      /** The topics its cards are tagged with, the most cards first. */
      topTopics: [...byTopic]
        .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5)
        .map(([path, count]) => ({ path, cards: count })),
      /** Its notes' note types, the most used first; built-in ones have no page to open. */
      noteTypes: noteTypes
        .filter((type) => type !== undefined)
        .toSorted((a, b) => b.notes - a.notes || a.name.localeCompare(b.name)),
    }
  },
})

export interface TopicNode {
  id: string
  path: string
  name: string
  title: string | null
  pinned: boolean
  cards: number
  /** 0–100, see `masteryOf`. */
  mastery: number
  hasMaterial: boolean
  children: TopicNode[]
}

export const topicTreeGet = defineQuery({
  id: 'topic.tree.get',
  title: 'Topic tree',
  schema: z.object({
    rootId: entityId
      .optional()
      .describe(
        'One topic alone, with its subtopics: a topic_tree_get result cut short reads on here.',
      ),
    ...pageParams('top-level topics (each with its subtopics)'),
  }),
  async run(params, ctx): Promise<TopicNode[] | Page<'topics', TopicNode>> {
    const { rootId } = params
    const { topics, byId } = await topicsIndex(ctx.store)
    const materials = await materialCounts(ctx, byId)
    const { figures } = await topicFigures(ctx)
    const byPath = [...topics].toSorted((a, b) => a.path.localeCompare(b.path))
    const node = (topic: Topic): TopicNode => ({
      id: topic.id,
      path: topic.path,
      name: topicName(topic.path),
      title: topic.title,
      pinned: topic.pinned,
      cards: figures.get(topic.path)?.cards ?? 0,
      mastery: masteryFrom(figures.get(topic.path) ?? noFigures()),
      hasMaterial: materialTotal(materials.get(topic.id)) > 0,
      children: byPath
        .filter(
          (t) =>
            t.path.startsWith(`${topic.path}::`) &&
            !t.path.slice(topic.path.length + 2).includes('::'),
        )
        .map(node),
    })
    // The tree's top: the topics without a parent, or the one asked for. A page is of these, each
    // whole with its subtopics.
    let top = byPath.filter((topic) => !topic.path.includes('::'))
    if (rootId) {
      const root = byId.get(rootId)
      if (!root) throw new CommandError('notFound', `No topic ${rootId}`)
      top = [root]
    }
    if (!asksPage(params)) return top.map(node)
    const { rows, paging } = pageOf(top, topicOrder(`topic.tree.get:${rootId ?? ''}`), params)
    return asPage('topics', rows.map(node), paging)
  },
})

/** Topics by path (unique), as the tree lists them. */
const topicOrder = (scope: string): PageOrder<Topic> => ({
  compare: (a, b) => compareText(a.path, b.path) || compareIds(a.id, b.id),
  key: ({ id, path }) => ({ id, path }),
  scope,
})

/** The live topics (a deck's only, with `deckId`), their material by kind and their figures. */
async function topicsIn(ctx: QueryContext, deckId: string | undefined) {
  const { topics, byId } = await topicsIndex(ctx.store)
  const materials = await materialCounts(ctx, byId)
  const { figures, deckTopics } = await topicFigures(ctx)
  // The topics the deck's cards reach, its subdecks' included (as `deck.get` counts them).
  let inDeck: Set<string> | null = null
  if (deckId) {
    inDeck = new Set()
    for (const deck of deckSubtree(await liveDecks(ctx.store), deckId))
      for (const path of deckTopics.get(deck.id) ?? []) inDeck.add(path)
  }
  return {
    topics: inDeck ? topics.filter((topic) => inDeck.has(topic.path)) : topics,
    materials,
    figures,
  }
}

/** Whether a topic with this material shows under a material filter: its own material, not its subtopics'. */
const shownBy = (filter: 'all' | 'with' | 'without', kinds: MaterialCounts | undefined) =>
  filter === 'all' || (filter === 'with') === materialTotal(kinds) > 0

/** How many topics each material filter of `topic.list` shows (a deck's only, with `deckId`, subdecks included). */
export const topicCount = defineQuery({
  id: 'topic.count',
  title: 'Count topics',
  schema: z.object({ deckId: entityId.optional() }),
  ai: 'never',
  async run({ deckId }, ctx) {
    const { topics, materials } = await topicsIn(ctx, deckId)
    const withMaterial = topics.filter((topic) => shownBy('with', materials.get(topic.id))).length
    return { all: topics.length, with: withMaterial, without: topics.length - withMaterial }
  },
})

export const topicList = defineQuery({
  id: 'topic.list',
  title: 'Topics',
  schema: z.object({
    filter: z.enum(['all', 'with', 'without']).optional(),
    /** `recent`: newest topics first; `studied`: most recently studied first. */
    sort: z.enum(topicOrders).optional(),
    /** The order reversed. */
    descending: z.boolean().optional(),
    query: z.string().optional(),
    /** Only the topics the deck's cards reach, subdecks included (as `deck.get` counts them). */
    deckId: entityId.optional(),
    ...pageParams('topics'),
  }),
  async run(params, ctx) {
    const { filter = 'all', sort = 'name', descending = false, query, deckId } = params
    const { topics, materials, figures } = await topicsIn(ctx, deckId)
    const needle = query?.trim().toLowerCase()
    const rows = topics
      .filter((topic) => shownBy(filter, materials.get(topic.id)))
      .filter(
        (topic) => !needle || `${topic.path} ${topic.title ?? ''}`.toLowerCase().includes(needle),
      )
      .map((topic) => {
        const own = figures.get(topic.path) ?? noFigures()
        const kinds = materials.get(topic.id) ?? noMaterial
        return {
          id: topic.id,
          path: topic.path,
          title: topic.title,
          summary: topic.summary,
          pinned: topic.pinned,
          cards: own.cards,
          due: own.due,
          mastery: masteryFrom(own),
          decks: own.decks.size,
          materials: materialTotal(kinds),
          /** Material by kind. */
          kinds: { ...kinds },
          lastStudied: own.lastStudied,
          createdAt: topic.createdAt,
        }
      })
    const order: Record<
      typeof sort,
      (a: (typeof rows)[number], b: (typeof rows)[number]) => number
    > = {
      name: (a, b) => a.path.localeCompare(b.path),
      mastery: (a, b) => a.mastery - b.mastery || a.path.localeCompare(b.path),
      cards: (a, b) => b.cards - a.cards || a.path.localeCompare(b.path),
      due: (a, b) => b.due - a.due || a.path.localeCompare(b.path),
      materials: (a, b) => b.materials - a.materials || a.path.localeCompare(b.path),
      recent: (a, b) => b.createdAt - a.createdAt || a.path.localeCompare(b.path),
      studied: (a, b) =>
        (b.lastStudied ?? -Infinity) - (a.lastStudied ?? -Infinity) || a.path.localeCompare(b.path),
    }
    // A total order (paths are unique), reversed whole when descending.
    const listed: PageOrder<(typeof rows)[number]> = {
      compare: (a, b) => (descending ? -1 : 1) * (order[sort](a, b) || compareIds(a.id, b.id)),
      key: (row) => ({
        id: row.id,
        path: row.path,
        mastery: row.mastery,
        cards: row.cards,
        due: row.due,
        materials: row.materials,
        createdAt: row.createdAt,
        lastStudied: row.lastStudied,
      }),
      scope: `topic.list:${JSON.stringify([filter, sort, descending, needle ?? '', deckId ?? ''])}`,
    }
    const shown = ({ createdAt: _createdAt, ...row }: (typeof rows)[number]) => row
    if (!asksPage(params)) return rows.toSorted(listed.compare).map(shown)
    const page = pageOf(rows, listed, params)
    return asPage('topics', page.rows.map(shown), page.paging)
  },
  /**
   * Each topic's id, path, title and figures. A whole list gives its first rows and how many
   * more; a page, its rows.
   */
  forAi(result) {
    const view = topicForAi
    if (isPage(result))
      return { topics: result.topics.map(view), total: result.total, nextCursor: result.nextCursor }
    const { rows: first, more } = firstRows(result)
    return {
      topics: first.map(view),
      ...(more
        ? {
            more,
            narrow:
              'Pass a query (or a deckId) for the others, or read them a page at a time: limit, then cursor.',
          }
        : {}),
    }
  },
})

/** A row of `topic.list` as the AI reads it. */
const topicForAi = ({
  id,
  path,
  title,
  cards,
  due,
  mastery,
  materials,
}: {
  id: string
  path: string
  title: string | null
  cards: number
  due: number
  mastery: number
  materials: number
}) => ({ id, path, title, cards, due, mastery, materials })

export const topicGet = defineQuery({
  id: 'topic.get',
  title: 'Topic',
  schema: z.object({ topicId: entityId }),
  async run({ topicId }, ctx) {
    const content = await load(ctx)
    // Any of its rows' ids names it; so does a topic made with nothing in it yet.
    const topic = await requireTopic(ctx.store, topicId)
    const cards = cardsTaggedWithin(content.cards, topic.path)
    const perDeck = new Map<string, number>()
    for (const card of cards) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    // Cards by maturity: mature from a 21-day interval (as Anki), relearning counts as learning.
    const states = { mature: 0, young: 0, learning: 0, new: 0 }
    for (const card of cards) {
      const state = content.view.states.get(card.id) ?? null
      if (!state || state.state === 'new') states.new += 1
      else if (state.state !== 'review') states.learning += 1
      else if (state.interval >= MATURE_DAYS) states.mature += 1
      else states.young += 1
    }
    return {
      id: topic.id,
      path: topic.path,
      title: topic.title,
      description: topic.description,
      summary: topic.summary,
      /** The summary was written by the AI, until the user edits it. */
      summaryDrafted: topic.summaryDrafted === true,
      pinned: topic.pinned,
      cards: cards.length,
      due: dueToday(content.view, cards),
      states,
      mastery: masteryOf(content.view, cards),
      /** Mastery a week ago, over the same cards: the page shows the change. */
      masteryWeekAgo: await masteryAt(ctx, content.view, cards, content.view.now - 7 * DAY_MS),
      /** When it last changed (ms): it or a subtopic. */
      updatedAt: Math.max(
        topic.updatedAt,
        ...content.topics
          .filter((t) => t.path === topic.path || t.path.startsWith(`${topic.path}::`))
          .map((t) => t.updatedAt),
      ),
      materials: { ...(content.materials.get(topic.id) ?? noMaterial) },
      subtopics: content.topics
        .filter(
          (t) =>
            t.path.startsWith(`${topic.path}::`) &&
            !t.path.slice(topic.path.length + 2).includes('::'),
        )
        .toSorted((a, b) => a.path.localeCompare(b.path))
        .map((t) => ({
          id: t.id,
          path: t.path,
          title: t.title,
          cards: cardsTaggedWithin(content.cards, t.path).length,
          mastery: masteryOf(content.view, cardsTaggedWithin(content.cards, t.path)),
          hasMaterial: materialTotal(content.materials.get(t.id)) > 0,
        })),
      decks: [...perDeck]
        .map(([id, count]) => ({
          id,
          name: content.decks.get(id)?.name ?? '',
          color: content.decks.get(id)?.color ?? 'grey',
          cards: count,
        }))
        .toSorted((a, b) => b.cards - a.cards || a.name.localeCompare(b.name)),
    }
  },
})

/** Results per kind under All; a single kind shows more. */
const SEARCH_LIMIT = 5
const SEARCH_LIMIT_ONE_KIND = 25
/** Characters around a match in material's text. */
const EXCERPT_AROUND = 60

/** A piece of `text` around the first `needle`, for showing a match in its context. */
function excerptAround(text: string, needle: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const at = flat.toLowerCase().indexOf(needle)
  if (at < 0) return flat.slice(0, EXCERPT_AROUND * 2)
  const from = Math.max(0, at - EXCERPT_AROUND)
  const to = Math.min(flat.length, at + needle.length + EXCERPT_AROUND)
  return `${from > 0 ? '…' : ''}${flat.slice(from, to)}${to < flat.length ? '…' : ''}`
}

export const searchResultsGet = defineQuery({
  id: 'search.results.get',
  title: 'Global search',
  schema: z.object({
    query: z.string(),
    filter: z.enum(['all', 'cards', 'topics', 'decks']).optional(),
  }),
  async run({ query, filter = 'all' }, ctx) {
    const needle = query.trim().toLowerCase()
    const empty = {
      totals: { cards: 0, topics: 0, decks: 0, material: 0 },
      cards: [],
      topics: [],
      decks: [],
      material: [],
    }
    if (!needle) return empty
    const content = await load(ctx)
    const hit = (...texts: (string | null | undefined)[]) =>
      texts.some((t) => t?.toLowerCase().includes(needle))
    const limit = filter === 'all' ? SEARCH_LIMIT : SEARCH_LIMIT_ONE_KIND
    const show = (kind: 'cards' | 'topics' | 'decks') => filter === 'all' || filter === kind

    // Cards: what Browse finds for the same query, so "Show all" there lists these. A query
    // Browse can't read (an unclosed quote, an unknown `is:`) finds none.
    const matched = await search(ctx, content, query).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'invalidParams') return []
      throw error
    })
    const cards = []
    for (const card of show('cards') ? matched.slice(0, limit) : []) {
      const summary = await summarize(card, content)
      cards.push({
        id: card.id,
        front: summary.front,
        deckName: summary.deckName,
        /** The topic that matched, else the card's first. */
        topic: card.tags.find((tag) => tag.toLowerCase().includes(needle)) ?? card.tags[0] ?? null,
        state: summary.state,
        due: summary.due,
        dueInDays: summary.dueInDays,
        lapses: summary.lapses,
      })
    }

    // Topics: their path, title and summary.
    const topicsMatched = content.topics
      .filter((topic) => hit(topic.path, topic.title, topic.summary))
      .toSorted((a, b) => a.path.localeCompare(b.path))
    const topics = (show('topics') ? topicsMatched.slice(0, limit) : []).map((topic) => {
      const within = cardsTaggedWithin(content.cards, topic.path)
      const kinds = content.materials.get(topic.id) ?? noMaterial
      return {
        id: topic.id,
        path: topic.path,
        title: topic.title,
        cards: within.length,
        documents: kinds.document,
        /** Its material notes (not cards' notes). */
        materialNotes: kinds.note,
        mastery: masteryOf(content.view, within),
      }
    })

    // Material: notes' text and every material's title (PDF text comes with an index, later).
    // By any of a topic's rows' ids: material in any of them is its.
    const topicOf = new Map(
      content.topics.flatMap((topic) => topic.rowIds.map((id) => [id, topic] as const)),
    )
    const materialMatched = (await ctx.store.all('materials')).filter(
      (m) => !m.deleted && topicOf.has(m.topicId) && hit(m.title, m.markdown),
    )
    const material = (show('topics') ? materialMatched.slice(0, limit) : []).map((m) => ({
      id: m.id,
      kind: m.kind,
      title: m.title,
      topicId: topicOf.get(m.topicId)!.id,
      topicPath: topicOf.get(m.topicId)!.path,
      excerpt: m.markdown && hit(m.markdown) ? excerptAround(m.markdown, needle) : null,
    }))

    // Decks: by name, or holding matching cards.
    const perDeck = new Map<string, number>()
    for (const card of matched) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    const decksMatched = [...content.decks.values()]
      .filter((deck) => hit(deck.name) || perDeck.has(deck.id))
      // Decks the query names first, then by how many matching cards they hold.
      .toSorted(
        (a, b) =>
          Number(hit(b.name)) - Number(hit(a.name)) ||
          (perDeck.get(b.id) ?? 0) - (perDeck.get(a.id) ?? 0),
      )
    const decks = (show('decks') ? decksMatched.slice(0, limit) : []).map((deck) => ({
      id: deck.id,
      name: deck.name,
      color: deck.color,
      path: deckPath(content.decks, deck.id),
      /** Its cards that match the query. */
      matching: perDeck.get(deck.id) ?? 0,
    }))

    return {
      totals: {
        cards: matched.length,
        topics: topicsMatched.length,
        decks: decksMatched.length,
        material: materialMatched.length,
      },
      cards,
      topics,
      decks,
      material,
    }
  },
  /** As the screen has it, each card's question as plain text. */
  forAi: ({ cards, ...found }) => ({
    ...found,
    cards: cards.map((card) => ({ ...card, front: faceText(card.front, LIST_TEXT) })),
  }),
})

const faceNoteTypes = new Map(builtInNoteTypes.map((type) => [type.id, type]))

/**
 * What a card's faces are rendered from: the card, its note, its note type (a deleted one too, so
 * a card still shows) and its deck's path; null when the card or its note isn't there.
 */
export const cardFaceGet = defineQuery({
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

/**
 * Cards by id, as stored (deleted ones too), null where there's none: what a selection acts on.
 * With `noteIds` instead, the live cards of those notes.
 */
export const cardList = defineQuery({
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
            /** Its note's type (null when the note is gone). */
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

/** A note's first field as plain text: what names it in a line. */
function firstLine(fields: Record<string, string>) {
  const text = (Object.values(fields)[0] ?? '')
    .replaceAll(/<[^>]*>/g, ' ')
    .replaceAll(/\{\{c\d+(?:,\d+)*::(.*?)(::.*?)?\}\}/g, '$1')
    .replaceAll(/[*_`#>~]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
  return text.length > 80 ? `${text.slice(0, 79)}…` : text
}

/**
 * What each entity is called on screen (a card's or note's first field, a deck's name, a topic's
 * path, a material's title), deleted ones included; null where there's nothing to call it.
 */
export const entityNamesGet = defineQuery({
  id: 'entity.names.get',
  title: 'Names of things',
  schema: z.object({
    entities: z.array(z.object({ kind: z.string(), id: z.string() })).max(1000),
  }),
  ai: 'never',
  async run({ entities }, ctx) {
    const names: (string | null)[] = []
    for (const { kind, id } of entities) {
      let name: string | null = null
      if (kind === 'card' || kind === 'note') {
        const noteId = kind === 'card' ? (await ctx.store.get('cards', id))?.noteId : id
        const note = noteId ? await ctx.store.get('notes', noteId) : undefined
        name = (note && firstLine(note.fields)) || null
      } else if (kind === 'deck') name = (await ctx.store.get('decks', id))?.name ?? null
      else if (kind === 'topic') name = (await ctx.store.get('topics', id))?.path ?? null
      else if (kind === 'material') name = (await ctx.store.get('materials', id))?.title ?? null
      names.push(name)
    }
    return names
  },
})

/**
 * Every live topic's id, path, title and whether it's pinned, from the topics alone: what a
 * screen needs to name and link topics, without `topic.list`'s counts.
 */
export const topicPathsList = defineQuery({
  id: 'topic.paths.list',
  title: 'Topic paths',
  ai: 'never',
  async run(_params, ctx) {
    return (await topicsIndex(ctx.store)).topics
      .map(({ id, path, title, pinned }) => ({ id, path, title, pinned }))
      .toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  },
})

/**
 * The topic rows that make no topic (`unusedTopics`): made with nothing in them, or left so when
 * their notes were untagged. No topic list shows them; `topic.unused.delete` tidies them away.
 */
export const topicUnusedList = defineQuery({
  id: 'topic.unused.list',
  title: 'Unused topics',
  ai: 'run',
  schema: z.object(pageParams('topics')).optional(),
  async run(params = {}, ctx) {
    const rows = (await unusedTopics(ctx.store, await ctx.store.all('topics'))).map(
      ({ id, path }) => ({ id, path }),
    )
    // By path as code units, as before paging.
    const order: PageOrder<(typeof rows)[number]> = {
      compare: (a, b) => compareIds(a.path, b.path) || compareIds(a.id, b.id),
      key: ({ id, path }) => ({ id, path }),
      scope: 'topic.unused.list',
    }
    if (!asksPage(params)) return rows.toSorted(order.compare)
    const { rows: page, paging } = pageOf(rows, order, params)
    return asPage('topics', page, paging)
  },
})
