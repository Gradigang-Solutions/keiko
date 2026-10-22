import { plainLine } from '@keiko/core'
import { z } from 'zod'
import { defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import { faceText, LIST_TEXT } from '../ai/views.ts'
import { masteryOf } from '../stats/queries.ts'
import { readCards, searchIn, summarize } from './cardQueries.ts'
import { deckPath, topicsIndex } from './lookup.ts'
import { cardsTaggedWithin, materialCounts, noMaterial } from './topicQueries.ts'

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
    const read = await readCards(ctx)
    const { view } = read
    const { topics: allTopics, byId } = await topicsIndex(ctx.store)
    const allMaterials = await ctx.store.all('materials')
    const hit = (...texts: (string | null | undefined)[]) =>
      texts.some((t) => t?.toLowerCase().includes(needle))
    const limit = filter === 'all' ? SEARCH_LIMIT : SEARCH_LIMIT_ONE_KIND
    const show = (kind: 'cards' | 'topics' | 'decks') => filter === 'all' || filter === kind

    // What Browse finds for the same query, so "Show all" there lists these; a query Browse can't
    // read finds none.
    const matched = await searchIn(ctx, read, query).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'invalidParams') return []
      throw error
    })
    const cards = []
    for (const card of show('cards') ? matched.slice(0, limit) : []) {
      const summary = await summarize(card, read)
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

    const materialKinds = materialCounts(allMaterials, byId)
    const topicsMatched = allTopics
      .filter((topic) => hit(topic.path, topic.title, topic.summary))
      .toSorted((a, b) => a.path.localeCompare(b.path))
    const topics = (show('topics') ? topicsMatched.slice(0, limit) : []).map((topic) => {
      const within = cardsTaggedWithin(view.cards, topic.path)
      const kinds = materialKinds.get(topic.id) ?? noMaterial
      return {
        id: topic.id,
        path: topic.path,
        title: topic.title,
        cards: within.length,
        documents: kinds.document,
        materialNotes: kinds.note,
        mastery: masteryOf(view, within),
      }
    })

    // Material in any of a topic's rows is its. TODO: search PDF text once it's indexed.
    const topicOf = new Map(
      allTopics.flatMap((topic) => topic.rowIds.map((id) => [id, topic] as const)),
    )
    const materialMatched = allMaterials.filter(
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
    const decksMatched = [...view.decks.values()]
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
      path: deckPath(view.decks, deck.id),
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

export const queries = [searchResultsGet, entityNamesGet] as const
