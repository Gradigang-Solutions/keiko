import {
  byDeckName,
  dailyLimit,
  deckLineage,
  isBuried,
  isStatusTag,
  nextStudyDayStart,
  topicPathsOf,
  type DeckRow,
  type DeckSettings,
  type LimitedKind,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { defineQuery, type QueryContext } from '../define.ts'
import { deckSorts, type DeckSort } from '../ui/types.ts'
import { CommandError } from '../errors.ts'
import { asksPage, asPage, isPage, pageOf, pageParams, type Page } from '../paging.ts'
import { studyView, todayQueues, type TodayQueue } from '../review/queries.ts'
import { deckPath, deckSubtree, entityId, liveDecks, noteTypeOf } from './lookup.ts'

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

function lowestParentLimit(view: StudyView, deckId: string, kind: LimitedKind) {
  const parents = deckLineage(view.decks, deckId).slice(1)
  const limits = parents.map(({ id, name }) => ({
    deckId: id,
    name,
    limit: dailyLimit(view.settingsOf(id), kind),
  }))
  return limits.toSorted((a, b) => a.limit - b.limit)[0] ?? null
}

function inheritingDecks(view: StudyView, deckId: string): number {
  const children = [...view.decks.values()].filter(
    (deck) => deck.parentId === deckId && view.inheritsFromParent(deck.id),
  )
  return children.reduce((sum, child) => sum + 1 + inheritingDecks(view, child.id), 0)
}

const deckList = defineQuery({
  id: 'deck.list',
  title: 'Decks',
  schema: z
    .object({
      rootId: entityId
        .optional()
        .describe('One deck alone, with its subdecks: a deck_list result cut short reads on here.'),
      topLevel: z
        .boolean()
        .optional()
        .describe('Leaves the subdecks out; the figures still include them.'),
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
    .describe(
      "new, learning and due (review cards) are what's there whatever today's limits, suspended cards left out; matureShare is from 0 to 1.",
    )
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
          .toSorted(byDeckName)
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
      const whole = await Promise.all(rows.map(node))
      const built = params.topLevel ? whole.map((deck) => ({ ...deck, children: [] })) : whole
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
    // The deck's settings, and its cards alone.
    const view = await studyView(ctx, {})
    const deck = view.decks.get(deckId)
    if (!deck) throw new CommandError('notFound', `No deck ${deckId}`)
    const inTree = deckSubtree([...view.decks.values()], deckId).map((d) => d.id)
    const cards = (await ctx.store.whereMany('cards', 'deckId', inTree))
      .flat()
      .filter((card) => !card.deleted)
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
      path: deckPath(view.decks, deck.id),
      /** A deleted preset's id never shows. */
      presetId:
        deck.presetId && (await livePresetIds(ctx)).has(deck.presetId) ? deck.presetId : null,
      settings: deck.settings satisfies DeckSettings,
      /** Its overrides, then its preset or parent (when inheriting), then the Review settings. */
      effective: view.settingsOf(deck.id),
      inherited: view.inheritedOf(deck.id),
      parentLimits: {
        newPerDay: lowestParentLimit(view, deck.id, 'new'),
        maxReviewsPerDay: lowestParentLimit(view, deck.id, 'review'),
      },
      subdecks: inTree.length - 1,
      inheritingSubdecks: inheritingDecks(view, deck.id),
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

export const queries = [deckList, deckGet] as const
