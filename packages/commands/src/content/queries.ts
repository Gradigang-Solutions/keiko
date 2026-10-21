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
  plainLine,
  templateOf,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type QueryContext } from '../define.ts'
import { deckSorts, topicOrders, type DeckSort } from '../ui/types.ts'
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
} from '../paging.ts'
import { studyView, todayQueues, type TodayQueue } from '../review/queries.ts'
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
  materials: ReadonlyMap<string, MaterialCounts>
  contentOf: ReturnType<typeof cardContents>
  positionOf: (cardId: string) => number | null
}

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

function lazyPositions(cards: readonly CardRow[]) {
  let positions: ReadonlyMap<string, number> | null = null
  return (cardId: string) => (positions ??= newPositions(cards)).get(cardId) ?? null
}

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

interface TopicFigures {
  cards: number
  /** Daily limits aside. */
  due: number
  /** Summed: `masteryOf` is its mean. */
  recall: number
  decks: Set<string>
  lastStudied: number | null
}

const noFigures = (): TopicFigures => ({
  cards: 0,
  due: 0,
  recall: 0,
  decks: new Set(),
  lastStudied: null,
})

const masteryFrom = (figures: TopicFigures) =>
  figures.cards === 0 ? 0 : Math.round((100 * figures.recall) / figures.cards)

// From the schedules alone: a card's row has its deck, state, last review and topic paths, so
// neither cards nor reviews are read.
async function topicFigures(ctx: QueryContext) {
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
    // As the queue counts it: suspended and buried cards aren't due.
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
  slot: string
  slotName: string
  deckId: string
  deckName: string
  deckPath: string
  /** With `back` and `answer`, HTML to read as text: Markdown rendered, math as written. */
  front: string
  back: string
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

const cardsTaggedWithin = (cards: readonly CardRow[], path: string) =>
  cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, path)))

const noMaterial: MaterialCounts = { document: 0, note: 0, link: 0, image: 0 }
const materialTotal = (counts: MaterialCounts | undefined) =>
  counts ? counts.document + counts.note + counts.link + counts.image : 0

const dueToday = (view: StudyView, cards: readonly CardRow[]) =>
  cards.filter((card) => {
    const kind = dueKind(view, card)
    return kind === 'review' || kind === 'learning'
  }).length

const cardGet = defineQuery({
  id: 'card.get',
  title: 'Card',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    // Never the collection.
    const view = await studyView(ctx, { cardIds: [cardId] })
    const content: Content = {
      cards: view.cards,
      decks: view.decks,
      topics: [],
      view,
      materials: new Map(),
      contentOf: cardContents(ctx.store, view.decks),
      // A position counts over every card, which this read avoids.
      positionOf: () => null,
    }
    const card = content.cards.find((c) => c.id === cardId)
    if (!card) throw await noCard(ctx.store, cardId)
    const { note, noteType } = await content.contentOf(card)
    return {
      ...(await summarize(card, content)),
      deckPath: deckPath(content.decks, card.deckId),
      fields: note && noteType ? fieldsByName(noteType, note.fields) : {},
    }
  },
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

const SEARCH_PAGE = { cards: 500, ids: 5000 }

const FIELD_TEXT = 200

const cardSearch = defineQuery({
  id: 'card.search',
  title: 'Search cards',
  schema: z
    .object({
      query: searchQuery,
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
      cards:
        shape === 'cards' ? await Promise.all(page.map((card) => summarize(card, content))) : [],
      cardIds: page.map((card) => card.id),
      values: fields
        ? await Promise.all(
            page.map(async (card) => {
              const own = await content.contentOf.fieldsOf(card)
              const picked: Record<string, string> = {}
              // The cut mark stays out of the value, which could be written back.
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
  forAi: ({ shape, cards, cardIds, values, total, nextCursor }) =>
    shape === 'ids'
      ? { cardIds, total, nextCursor }
      : shape === 'fields'
        ? {
            cards: values.map(({ cardId, cut, ...rest }) => ({
              id: cardId,
              ...rest,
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

const cardCount = defineQuery({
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

const GROUPS_LISTED = 100

const cardGroupsCount = defineQuery({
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
      total: found.length,
      groups: groups.slice(0, GROUPS_LISTED),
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
  presetId: string | null
  /** Every figure includes its subdecks, as in Anki; suspended cards included here. */
  total: number
  /** Not suspended; this and `learning` and `due` whatever today's limit. */
  new: number
  learning: number
  due: number
  matureShare: number
  /** A parent topic counts; status tags don't. */
  topics: number
  lastStudied: number | null
  /** On a listed deck (not its subdecks) when asked for, or sorted by due. */
  today?: TodayQueue
  children: DeckNode[]
}

const deckOrder: Record<Exclude<DeckSort, 'name'>, (a: DeckNode, b: DeckNode) => number> = {
  due: (a, b) => (b.today?.total ?? 0) - (a.today?.total ?? 0),
  studied: (a, b) => (b.lastStudied ?? -Infinity) - (a.lastStudied ?? -Infinity),
  maturity: (a, b) => b.matureShare - a.matureShare,
}

async function livePresetIds(ctx: QueryContext): Promise<Set<string>> {
  return new Set(
    (await ctx.store.all('presets')).filter((p) => !p.deleted).map((preset) => preset.id),
  )
}

const byDeckName = (a: DeckRow, b: DeckRow) => compareText(a.name, b.name) || compareIds(a.id, b.id)

const deckList = defineQuery({
  id: 'deck.list',
  title: 'Decks',
  schema: z
    .object({
      rootId: entityId
        .optional()
        .describe('One deck alone, with its subdecks: a deck_list result cut short reads on here.'),
      today: z
        .boolean()
        .optional()
        .describe(
          "Adds what today's limits let a session of each listed deck hold, as review_queue_get gives.",
        ),
      sort: z
        .enum(deckSorts)
        .optional()
        .describe(
          "Orders the listed decks: name (the default), due (today's cards), studied (latest first) or maturity.",
        ),
      ...pageParams('top-level decks (each with its subdecks)'),
    })
    .optional(),
  async run(params = {}, ctx): Promise<DeckNode[] | Page<'decks', DeckNode>> {
    // Never every card or review.
    const decks = await liveDecks(ctx.store)
    const byId = new Map(decks.map((deck) => [deck.id, deck]))
    const live = await livePresetIds(ctx)
    const dayEnd = nextStudyDayStart(
      ctx.now,
      ctx.timeZone,
      await ctx.settings.get('general.dayStart'),
    )
    const dueIn = async (deckId: string, index: 'deckReview' | 'deckLearning') => {
      const due = await ctx.store.range('schedules', index, { prefix: deckId, to: dayEnd })
      const cards = await ctx.store.getMany(
        'cards',
        due.map((row) => row.id),
      )
      return cards.filter((card) => card && !isBuried(card, ctx.now)).length
    }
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
    // A page is of these, each whole with its subdecks.
    const { rootId } = params
    const root = rootId === undefined ? undefined : byId.get(rootId)
    if (rootId !== undefined && !root) throw new CommandError('notFound', `No deck ${rootId}`)
    const top = root ? [root] : decks.filter((deck) => deck.parentId === null)
    const sort = params.sort ?? 'name'
    const nodes = async (rows: DeckRow[]): Promise<DeckNode[]> => {
      const built = await Promise.all(rows.map(node))
      if (!params.today && sort !== 'due') return built
      const today = await todayQueues(
        ctx,
        built.map((deck) => deck.id),
      )
      return built.map((deck, i) => ({ ...deck, today: today[i]! }))
    }
    const sorted = top.toSorted(byDeckName)
    if (sort === 'name') {
      if (!asksPage(params)) return nodes(sorted)
      const { rows, paging } = pageOf(sorted, params)
      return asPage('decks', await nodes(rows), paging)
    }
    // Every top-level deck is built to be ordered by its figures.
    const ordered = (await nodes(sorted)).toSorted((a, b) => deckOrder[sort](a, b))
    if (!asksPage(params)) return ordered
    const { rows, paging } = pageOf(ordered, params)
    return asPage('decks', rows, paging)
  },
  forAi: (result) => {
    const flat = (nodes: readonly DeckNode[]): DeckNode[] =>
      nodes.flatMap((deck) => [deck, ...flat(deck.children)])
    const rows = (nodes: readonly DeckNode[]) =>
      flat(nodes).map(
        ({ id, path, total, new: fresh, learning, due, matureShare, topics, today }) => ({
          id,
          path,
          cards: total,
          new: fresh,
          learning,
          due,
          matureShare: Math.round(matureShare * 100) / 100,
          topics,
          ...(today ? { today } : {}),
        }),
      )
    return isPage(result)
      ? { decks: rows(result.decks), total: result.total, nextCursor: result.nextCursor }
      : rows(result)
  },
})

const deckGet = defineQuery({
  id: 'deck.get',
  title: 'Deck',
  schema: z.object({ deckId: entityId }),
  async run({ deckId }, ctx) {
    const content = await load(ctx)
    const deck = content.decks.get(deckId)
    if (!deck) throw new CommandError('notFound', `No deck ${deckId}`)
    const inTree = new Set(deckSubtree([...content.decks.values()], deckId).map((d) => d.id))
    const cards = content.cards.filter((card) => inTree.has(card.deckId))
    const reached = new Set<string>()
    const byTopic = new Map<string, number>()
    for (const card of cards) {
      for (const path of topicPathsOf(card.tags)) reached.add(path)
      for (const tag of card.tags)
        if (!isStatusTag(tag)) byTopic.set(tag, (byTopic.get(tag) ?? 0) + 1)
    }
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
      /** A deleted preset's id never shows. */
      presetId:
        deck.presetId && (await livePresetIds(ctx)).has(deck.presetId) ? deck.presetId : null,
      settings: deck.settings satisfies DeckSettings,
      /** Its overrides, then its preset or parent (when inheriting), then the Review settings. */
      effective: content.view.settingsOf(deck.id),
      createdAt: deck.createdAt,
      total: cards.length,
      notes: noteTypes.reduce((n, type) => n + (type?.notes ?? 0), 0),
      topics: reached.size,
      topTopics: [...byTopic]
        .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5)
        .map(([path, count]) => ({ path, cards: count })),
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
  mastery: number
  hasMaterial: boolean
  children: TopicNode[]
}

const topicTreeGet = defineQuery({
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
    // A page is of these, each whole with its subtopics.
    let top = byPath.filter((topic) => !topic.path.includes('::'))
    if (rootId) {
      const root = byId.get(rootId)
      if (!root) throw new CommandError('notFound', `No topic ${rootId}`)
      top = [root]
    }
    if (!asksPage(params)) return top.map(node)
    const { rows, paging } = pageOf(top, params)
    return asPage('topics', rows.map(node), paging)
  },
})

async function topicsIn(ctx: QueryContext, deckId: string | undefined) {
  const { topics, byId } = await topicsIndex(ctx.store)
  const materials = await materialCounts(ctx, byId)
  const { figures, deckTopics } = await topicFigures(ctx)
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

// Its own material, not its subtopics'.
const shownBy = (filter: 'all' | 'with' | 'without', kinds: MaterialCounts | undefined) =>
  filter === 'all' || (filter === 'with') === materialTotal(kinds) > 0

const topicCount = defineQuery({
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

const topicList = defineQuery({
  id: 'topic.list',
  title: 'Topics',
  schema: z.object({
    filter: z.enum(['all', 'with', 'without']).optional(),
    sort: z.enum(topicOrders).optional(),
    descending: z.boolean().optional(),
    query: z.string().optional(),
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
    // Reversed whole when descending.
    const sorted = rows
      .toSorted((a, b) => (descending ? -1 : 1) * (order[sort](a, b) || compareIds(a.id, b.id)))
      .map(({ createdAt: _createdAt, ...row }) => row)
    if (!asksPage(params)) return sorted
    const { rows: page, paging } = pageOf(sorted, params)
    return asPage('topics', page, paging)
  },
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

const topicGet = defineQuery({
  id: 'topic.get',
  title: 'Topic',
  schema: z.object({ topicId: entityId }),
  async run({ topicId }, ctx) {
    const content = await load(ctx)
    const topic = await requireTopic(ctx.store, topicId)
    const cards = cardsTaggedWithin(content.cards, topic.path)
    const perDeck = new Map<string, number>()
    for (const card of cards) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    // Mature from a 21-day interval, as Anki; relearning counts as learning.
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
      summaryDrafted: topic.summaryDrafted === true,
      pinned: topic.pinned,
      cards: cards.length,
      due: dueToday(content.view, cards),
      states,
      mastery: masteryOf(content.view, cards),
      masteryWeekAgo: await masteryAt(ctx, content.view, cards, content.view.now - 7 * DAY_MS),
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

const SEARCH_LIMIT = 5
const SEARCH_LIMIT_ONE_KIND = 25
const EXCERPT_AROUND = 60

function excerptAround(text: string, needle: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const at = flat.toLowerCase().indexOf(needle)
  if (at < 0) return flat.slice(0, EXCERPT_AROUND * 2)
  const from = Math.max(0, at - EXCERPT_AROUND)
  const to = Math.min(flat.length, at + needle.length + EXCERPT_AROUND)
  return `${from > 0 ? '…' : ''}${flat.slice(from, to)}${to < flat.length ? '…' : ''}`
}

const searchResultsGet = defineQuery({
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

    // What Browse finds for the same query, so "Show all" there lists these; a query Browse can't
    // read finds none.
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
        topic: card.tags.find((tag) => tag.toLowerCase().includes(needle)) ?? card.tags[0] ?? null,
        state: summary.state,
        due: summary.due,
        dueInDays: summary.dueInDays,
        lapses: summary.lapses,
      })
    }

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
        materialNotes: kinds.note,
        mastery: masteryOf(content.view, within),
      }
    })

    // Material in any of a topic's rows is its. TODO: search PDF text once it's indexed.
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

    const perDeck = new Map<string, number>()
    for (const card of matched) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    const decksMatched = [...content.decks.values()]
      .filter((deck) => hit(deck.name) || perDeck.has(deck.id))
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
  forAi: ({ cards, ...found }) => ({
    ...found,
    cards: cards.map((card) => ({ ...card, front: faceText(card.front, LIST_TEXT) })),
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

function firstLine(fields: Record<string, string>) {
  const text = plainLine(Object.values(fields)[0] ?? '')
    .replaceAll(/\{\{c\d+(?:,\d+)*::(.*?)(::.*?)?\}\}/g, '$1')
    .replaceAll(/[*_`#>~]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
  return text.length > 80 ? `${text.slice(0, 79)}…` : text
}

const entityNamesGet = defineQuery({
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

const topicPathsList = defineQuery({
  id: 'topic.paths.list',
  title: 'Topic paths',
  ai: 'never',
  async run(_params, ctx) {
    return (await topicsIndex(ctx.store)).topics
      .map(({ id, path, title, pinned }) => ({ id, path, title, pinned }))
      .toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  },
})

const topicUnusedList = defineQuery({
  id: 'topic.unused.list',
  title: 'Unused topics',
  ai: 'run',
  schema: z.object(pageParams('topics')).optional(),
  async run(params = {}, ctx) {
    const rows = (await unusedTopics(ctx.store, await ctx.store.all('topics')))
      .map(({ id, path }) => ({ id, path }))
      .toSorted((a, b) => compareIds(a.path, b.path) || compareIds(a.id, b.id))
    if (!asksPage(params)) return rows
    const { rows: page, paging } = pageOf(rows, params)
    return asPage('topics', page, paging)
  },
})

export const queries = [
  cardGet,
  cardSearch,
  cardCount,
  cardGroupsCount,
  deckList,
  deckGet,
  topicTreeGet,
  topicList,
  topicCount,
  topicGet,
  searchResultsGet,
  cardFaceGet,
  cardList,
  entityNamesGet,
  topicPathsList,
  topicUnusedList,
] as const
