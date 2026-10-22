import {
  DAY_MS,
  MATURE_DAYS,
  dueKind,
  isChildTopic,
  isWithinTopic,
  scheduleAvailability,
  type MaterialKind,
  type MaterialRow,
  topicName,
  type CardRow,
  type StudyView,
  type Topic,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type QueryContext } from '../define.ts'
import { topicOrders } from '../ui/types.ts'
import { CommandError } from '../errors.ts'
import { firstRows } from '../ai/views.ts'
import { asksPage, asPage, compareIds, isPage, pageOf, pageParams, type Page } from '../paging.ts'
import { studyView } from '../review/queries.ts'
import { masteryAt, masteryFrom, masteryOf, recallOf } from '../stats/queries.ts'
import {
  deckSubtree,
  entityId,
  liveCards,
  liveDecks,
  requireTopic,
  topicsIndex,
  unusedTopics,
} from './lookup.ts'

export type MaterialCounts = Record<MaterialKind, number>

export const noMaterial: MaterialCounts = { document: 0, note: 0, link: 0, image: 0 }

/** By topic id, whichever of its rows the material is in. */
export function materialCounts(
  materials: readonly MaterialRow[],
  topicsById: ReadonlyMap<string, Topic>,
): Map<string, MaterialCounts> {
  const counts = new Map<string, MaterialCounts>()
  for (const m of materials) {
    if (m.deleted) continue
    const topicId = topicsById.get(m.topicId)?.id ?? m.topicId
    const kinds = counts.get(topicId) ?? { ...noMaterial }
    kinds[m.kind] += 1
    counts.set(topicId, kinds)
  }
  return counts
}

const materialTotal = (counts: MaterialCounts | undefined) =>
  counts ? counts.document + counts.note + counts.link + counts.image : 0

export const cardsTaggedWithin = (cards: readonly CardRow[], path: string) =>
  cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, path)))

interface TopicFigures {
  cards: number
  /** Daily limits aside. */
  due: number
  /** Summed: mastery is its mean. */
  recall: number
  decks: Set<string>
  lastStudied: number | null
}

const masteryOfFigures = (figures: TopicFigures) => masteryFrom(figures.recall, figures.cards)

const noFigures = (): TopicFigures => ({
  cards: 0,
  due: 0,
  recall: 0,
  decks: new Set(),
  lastStudied: null,
})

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
    const recall = recallOf(view, row.deckId, row.state, view.now)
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
    const materials = materialCounts(await ctx.store.all('materials'), byId)
    const { figures } = await topicFigures(ctx)
    const byPath = [...topics].toSorted((a, b) => a.path.localeCompare(b.path))
    const node = (topic: Topic): TopicNode => ({
      id: topic.id,
      path: topic.path,
      name: topicName(topic.path),
      title: topic.title,
      pinned: topic.pinned,
      cards: figures.get(topic.path)?.cards ?? 0,
      mastery: masteryOfFigures(figures.get(topic.path) ?? noFigures()),
      hasMaterial: materialTotal(materials.get(topic.id)) > 0,
      children: byPath.filter((t) => isChildTopic(t.path, topic.path)).map(node),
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
  const materials = materialCounts(await ctx.store.all('materials'), byId)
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
          mastery: masteryOfFigures(own),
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

const dueToday = (view: StudyView, cards: readonly CardRow[]) =>
  cards.filter((card) => {
    const kind = dueKind(view, card)
    return kind === 'review' || kind === 'learning'
  }).length

const topicGet = defineQuery({
  id: 'topic.get',
  title: 'Topic',
  schema: z.object({ topicId: entityId }),
  async run({ topicId }, ctx) {
    const topic = await requireTopic(ctx.store, topicId)
    const { topics, byId } = await topicsIndex(ctx.store)
    const subtopics = topics
      .filter((t) => isChildTopic(t.path, topic.path))
      .toSorted((a, b) => a.path.localeCompare(b.path))
    const cards = cardsTaggedWithin(await liveCards(ctx.store), topic.path)
    // These cards' schedules alone, without their history.
    const view = await studyView(ctx, { queue: cards.map((card) => card.id) })
    const materials = materialCounts(
      (
        await ctx.store.whereMany('materials', 'topicId', [
          ...new Set([topic, ...subtopics].flatMap((t) => [t.id, ...t.rowIds])),
        ])
      ).flat(),
      byId,
    )
    const perDeck = new Map<string, number>()
    for (const card of cards) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    // Mature from a 21-day interval, as Anki; relearning counts as learning.
    const states = { mature: 0, young: 0, learning: 0, new: 0 }
    for (const card of cards) {
      const state = view.states.get(card.id) ?? null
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
      due: dueToday(view, cards),
      states,
      mastery: masteryOf(view, cards),
      masteryWeekAgo: await masteryAt(ctx, view, cards, view.now - 7 * DAY_MS),
      updatedAt: Math.max(
        topic.updatedAt,
        ...topics.filter((t) => isWithinTopic(t.path, topic.path)).map((t) => t.updatedAt),
      ),
      materials: { ...(materials.get(topic.id) ?? noMaterial) },
      subtopics: subtopics.map((t) => {
        const within = cardsTaggedWithin(cards, t.path)
        return {
          id: t.id,
          path: t.path,
          title: t.title,
          cards: within.length,
          mastery: masteryOf(view, within),
          hasMaterial: materialTotal(materials.get(t.id)) > 0,
        }
      }),
      decks: [...perDeck]
        .map(([id, count]) => ({
          id,
          name: view.decks.get(id)?.name ?? '',
          color: view.decks.get(id)?.color ?? 'grey',
          cards: count,
        }))
        .toSorted((a, b) => b.cards - a.cards || a.name.localeCompare(b.name)),
    }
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
  topicTreeGet,
  topicList,
  topicCount,
  topicGet,
  topicPathsList,
  topicUnusedList,
] as const
