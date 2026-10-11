import {
  dueKind,
  isWithinTopic,
  matchesSearch,
  parseSearch,
  SearchSyntaxError,
  topicName,
  type CardRow,
  type CardStatus,
  type DeckRow,
  type DeckSettings,
  type SearchTerm,
  type StudyView,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { studyView } from '../review/queries.ts'
import { masteryOf } from '../stats/queries.ts'
import { deckPath, entityId, liveTopics } from './lookup.ts'

interface Content {
  cards: readonly CardRow[]
  decks: ReadonlyMap<string, DeckRow>
  topics: TopicRow[]
  view: StudyView
  /** Live material per topic id. */
  materials: ReadonlyMap<string, number>
}

async function load(ctx: QueryContext): Promise<Content> {
  const view = await studyView(ctx)
  const materials = new Map<string, number>()
  for (const m of await ctx.store.all('materials')) {
    if (!m.deleted) materials.set(m.topicId, (materials.get(m.topicId) ?? 0) + 1)
  }
  return {
    cards: view.cards,
    decks: view.decks,
    topics: await liveTopics(ctx.store),
    view,
    materials,
  }
}

function statusesOf(view: StudyView, card: CardRow): Set<CardStatus> {
  const state = view.states.get(card.id)?.state ?? 'new'
  const statuses = new Set<CardStatus>([state === 'relearning' ? 'learning' : state])
  const kind = dueKind(view, card)
  if (kind === 'review' || kind === 'learning') statuses.add('due')
  if (card.suspended) statuses.add('suspended')
  if (card.buriedUntil !== null && card.buriedUntil > view.now) statuses.add('buried')
  if (card.flagged) statuses.add('flagged')
  return statuses
}

function parse(query: string): SearchTerm[] {
  try {
    return parseSearch(query)
  } catch (error) {
    if (error instanceof SearchSyntaxError) throw new CommandError('invalidParams', error.message)
    throw error
  }
}

function search(content: Content, query: string): CardRow[] {
  const terms = parse(query)
  return content.cards
    .filter((card) =>
      matchesSearch(
        {
          ...card,
          deckPath: deckPath(content.decks, card.deckId),
          statuses: statusesOf(content.view, card),
        },
        terms,
      ),
    )
    .toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}

export interface CardSummary {
  id: string
  noteId: string
  deckId: string
  deckName: string
  type: CardRow['type']
  ord: number
  front: string
  back: string
  tags: string[]
  flagged: boolean
  suspended: boolean
  buried: boolean
  createdAt: number
  state: 'new' | 'learning' | 'review' | 'relearning'
  /** Null for a new card. */
  due: number | null
  /** Days. */
  interval: number
  reps: number
  lapses: number
  /** FSRS memory state (null under SM-2 or before the first review). */
  stability: number | null
  difficulty: number | null
}

function summarize(card: CardRow, content: Content): CardSummary {
  const now = content.view.now
  const state = content.view.states.get(card.id) ?? null
  return {
    id: card.id,
    noteId: card.noteId,
    deckId: card.deckId,
    deckName: content.decks.get(card.deckId)?.name ?? '',
    type: card.type,
    ord: card.ord,
    front: card.front,
    back: card.back,
    tags: card.tags,
    flagged: card.flagged,
    suspended: card.suspended,
    buried: card.buriedUntil !== null && card.buriedUntil > now,
    createdAt: card.createdAt,
    state: state?.state ?? 'new',
    due: state && state.state !== 'new' ? state.due : null,
    interval: state?.interval ?? 0,
    reps: state?.reps ?? 0,
    lapses: state?.lapses ?? 0,
    stability: state?.stability ?? null,
    difficulty: state?.difficulty ?? null,
  }
}

const cardsTaggedWithin = (cards: readonly CardRow[], path: string) =>
  cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, path)))

export const cardGet = defineQuery({
  id: 'card.get',
  title: 'Card',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    // This card, its schedule and its reviews: never the collection.
    const view = await studyView(ctx, { cardIds: [cardId] })
    const content = { cards: view.cards, decks: view.decks, topics: [], view, materials: new Map() }
    const card = content.cards.find((c) => c.id === cardId)
    if (!card) throw new CommandError('notFound', `No card ${cardId}`)
    return { ...summarize(card, content), deckPath: deckPath(content.decks, card.deckId) }
  },
})

export const cardSearch = defineQuery({
  id: 'card.search',
  title: 'Search cards',
  schema: z.object({
    query: z.string(),
    limit: z.number().int().min(1).max(500).optional(),
    /** Opaque; pass back `nextCursor`. */
    cursor: z.string().regex(/^\d+$/).optional(),
  }),
  async run({ query, limit = 50, cursor }, ctx) {
    const content = await load(ctx)
    const matches = search(content, query)
    const offset = cursor ? Number(cursor) : 0
    const page = matches.slice(offset, offset + limit)
    return {
      cards: page.map((card) => summarize(card, content)),
      total: matches.length,
      nextCursor: offset + limit < matches.length ? String(offset + limit) : null,
    }
  },
})

export const cardCount = defineQuery({
  id: 'card.count',
  title: 'Count cards',
  schema: z.object({ query: z.string() }),
  async run({ query }, ctx) {
    return search(await load(ctx), query).length
  },
})

export interface DeckNode {
  id: string
  name: string
  color: DeckRow['color']
  path: string
  /** Counts include subdecks. */
  total: number
  new: number
  learning: number
  /** Reviews due today. */
  due: number
  /** Share of cards with a mature interval (≥ 21 days), 0–100. */
  maturity: number
  lastStudied: number | null
  children: DeckNode[]
}

export const deckList = defineQuery({
  id: 'deck.list',
  title: 'Decks',
  async run(_params, ctx) {
    const content = await load(ctx)
    const decks = [...content.decks.values()]
    const { view } = content
    const node = (deck: DeckRow): DeckNode => {
      const children = decks
        .filter((d) => d.parentId === deck.id)
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(node)
      const own = content.cards.filter((card) => card.deckId === deck.id)
      const sum = (pick: (child: DeckNode) => number) => children.reduce((n, c) => n + pick(c), 0)
      const states = own.map((card) => view.states.get(card.id) ?? null)
      const total = own.length + sum((c) => c.total)
      const mature =
        states.filter((st) => st?.state === 'review' && st.interval >= 21).length +
        sum((c) => Math.round((c.maturity * c.total) / 100))
      // A loop, not Math.max(...): a big deck's reviews would overflow the argument list.
      let lastStudied = -Infinity
      for (const card of own) {
        for (const review of view.reviewsByCard.get(card.id) ?? []) {
          lastStudied = Math.max(lastStudied, review.at)
        }
      }
      for (const child of children)
        lastStudied = Math.max(lastStudied, child.lastStudied ?? -Infinity)
      return {
        id: deck.id,
        name: deck.name,
        color: deck.color,
        path: deckPath(content.decks, deck.id),
        total,
        new: states.filter((st) => !st || st.state === 'new').length + sum((c) => c.new),
        learning:
          own.filter((card) => dueKind(view, card) === 'learning').length + sum((c) => c.learning),
        due: own.filter((card) => dueKind(view, card) === 'review').length + sum((c) => c.due),
        maturity: total ? Math.round((100 * mature) / total) : 0,
        lastStudied: Number.isFinite(lastStudied) ? lastStudied : null,
        children,
      }
    }
    return decks
      .filter((deck) => deck.parentId === null)
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map(node)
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
    const cards = content.cards.filter((card) => card.deckId === deckId)
    const byTopic = new Map<string, number>()
    for (const card of cards)
      for (const tag of card.tags) byTopic.set(tag, (byTopic.get(tag) ?? 0) + 1)
    return {
      id: deck.id,
      name: deck.name,
      color: deck.color,
      parentId: deck.parentId,
      path: deckPath(content.decks, deck.id),
      settings: deck.settings satisfies DeckSettings,
      /** What the deck actually uses, after inheriting from its parent and the Review settings. */
      effective: content.view.settingsOf(deck.id),
      total: cards.length,
      topTopics: [...byTopic]
        .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5)
        .map(([path, count]) => ({ path, cards: count })),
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
  schema: z.object({ rootId: entityId.optional() }),
  async run({ rootId }, ctx) {
    const content = await load(ctx)
    const byPath = [...content.topics].toSorted((a, b) => a.path.localeCompare(b.path))
    const node = (topic: TopicRow): TopicNode => ({
      id: topic.id,
      path: topic.path,
      name: topicName(topic.path),
      title: topic.title,
      pinned: topic.pinned,
      cards: cardsTaggedWithin(content.cards, topic.path).length,
      mastery: masteryOf(content.view, cardsTaggedWithin(content.cards, topic.path)),
      hasMaterial: (content.materials.get(topic.id) ?? 0) > 0,
      children: byPath
        .filter(
          (t) =>
            t.path.startsWith(`${topic.path}::`) &&
            !t.path.slice(topic.path.length + 2).includes('::'),
        )
        .map(node),
    })
    if (rootId) {
      const root = content.topics.find((t) => t.id === rootId)
      if (!root) throw new CommandError('notFound', `No topic ${rootId}`)
      return [node(root)]
    }
    return byPath.filter((topic) => !topic.path.includes('::')).map(node)
  },
})

export const topicList = defineQuery({
  id: 'topic.list',
  title: 'Topics',
  schema: z.object({
    filter: z.enum(['all', 'with', 'without']).optional(),
    sort: z.enum(['mastery', 'name', 'cards', 'recent']).optional(),
    query: z.string().optional(),
  }),
  async run({ filter = 'all', sort = 'name', query }, ctx) {
    const content = await load(ctx)
    const needle = query?.trim().toLowerCase()
    const rows = content.topics
      .filter((topic) => {
        const has = (content.materials.get(topic.id) ?? 0) > 0
        return filter === 'all' || (filter === 'with') === has
      })
      .filter(
        (topic) => !needle || `${topic.path} ${topic.title ?? ''}`.toLowerCase().includes(needle),
      )
      .map((topic) => {
        const cards = cardsTaggedWithin(content.cards, topic.path)
        return {
          id: topic.id,
          path: topic.path,
          title: topic.title,
          summary: topic.summary,
          pinned: topic.pinned,
          cards: cards.length,
          mastery: masteryOf(content.view, cards),
          decks: new Set(cards.map((card) => card.deckId)).size,
          materials: content.materials.get(topic.id) ?? 0,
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
      recent: (a, b) => b.createdAt - a.createdAt || a.path.localeCompare(b.path),
    }
    return rows.toSorted(order[sort]).map(({ createdAt: _createdAt, ...row }) => row)
  },
})

export const topicGet = defineQuery({
  id: 'topic.get',
  title: 'Topic',
  schema: z.object({ topicId: entityId }),
  async run({ topicId }, ctx) {
    const content = await load(ctx)
    const topic = content.topics.find((t) => t.id === topicId)
    if (!topic) throw new CommandError('notFound', `No topic ${topicId}`)
    const cards = cardsTaggedWithin(content.cards, topic.path)
    const perDeck = new Map<string, number>()
    for (const card of cards) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    return {
      id: topic.id,
      path: topic.path,
      title: topic.title,
      description: topic.description,
      summary: topic.summary,
      pinned: topic.pinned,
      cards: cards.length,
      mastery: masteryOf(content.view, cards),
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
        })),
      decks: [...perDeck]
        .map(([id, count]) => ({ id, name: content.decks.get(id)?.name ?? '', cards: count }))
        .toSorted((a, b) => b.cards - a.cards || a.name.localeCompare(b.name)),
    }
  },
})

const SEARCH_LIMIT = 5

export const searchResultsGet = defineQuery({
  id: 'search.results.get',
  title: 'Global search',
  schema: z.object({
    query: z.string(),
    filter: z.enum(['all', 'cards', 'topics', 'decks']).optional(),
  }),
  async run({ query, filter = 'all' }, ctx) {
    const content = await load(ctx)
    const needle = query.trim().toLowerCase()
    const hit = (...texts: (string | null)[]) =>
      needle !== '' && texts.some((t) => t?.toLowerCase().includes(needle))
    const want = (kind: 'cards' | 'topics' | 'decks') => filter === 'all' || filter === kind
    return {
      cards: want('cards')
        ? content.cards
            .filter((card) => hit(card.front, card.back))
            .slice(0, SEARCH_LIMIT)
            .map((card) => ({
              id: card.id,
              front: card.front,
              deckName: content.decks.get(card.deckId)?.name ?? '',
            }))
        : [],
      topics: want('topics')
        ? content.topics
            .filter((topic) => hit(topic.path, topic.title))
            .slice(0, SEARCH_LIMIT)
            .map((topic) => ({ id: topic.id, path: topic.path, title: topic.title }))
        : [],
      decks: want('decks')
        ? [...content.decks.values()]
            .filter((deck) => hit(deck.name))
            .slice(0, SEARCH_LIMIT)
            .map((deck) => ({
              id: deck.id,
              name: deck.name,
              path: deckPath(content.decks, deck.id),
            }))
        : [],
    }
  },
})
