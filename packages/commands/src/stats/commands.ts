import { sameJson, type JsonValue } from '@keiko/core'
import { z } from 'zod'
import { entityId, newId, requireDeck, requireTopic } from '../content/lookup.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  MAX_STATS_CARDS,
  newStatsCard,
  readStatsLayout,
  startingStatsCard,
  STATS_LAYOUT,
  statsCardChanges,
  statsCardProblem,
  wholeStatsCard,
  type StatsCard,
  type StoredStatsCard,
} from './layout.ts'

const statsCardId = entityId.describe('From stats.layout.get.')

async function saveCards(ctx: CommandContext, cards: readonly StoredStatsCard[]) {
  await ctx.store.put('settings', {
    id: STATS_LAYOUT,
    value: { cards: cards.map((card) => card.raw as JsonValue) },
  })
}

const placeOf = (cards: readonly StoredStatsCard[], id: string) => {
  const place = cards.findIndex((card) => card.id === id)
  if (place < 0) throw new CommandError('notFound', `No stats card ${id}`)
  return place
}

function checked(card: StatsCard): StoredStatsCard {
  const problem = statsCardProblem(card)
  if (problem) throw new CommandError('failed', problem)
  return { id: card.id, raw: card, card }
}

async function checkScope(ctx: CommandContext, scope: StatsCard['scope']) {
  if (scope?.deckId) await requireDeck(ctx.store, scope.deckId)
  if (scope?.topicId) await requireTopic(ctx.store, scope.topicId)
}

const statsCardAdd = defineCommand({
  id: 'stats.card.add',
  title: 'Add stats card',
  schema: newStatsCard.extend({
    statsCardId: newId.optional(),
    beforeId: entityId.optional().describe('The card it goes before. Unset: last.'),
  }),
  writes: true,
  ai: 'propose',
  async execute({ statsCardId: requested, beforeId, ...options }, ctx) {
    const { cards } = await readStatsLayout(ctx.store)
    if (requested && cards.some((card) => card.id === requested)) return { statsCardId: requested }
    if (cards.length >= MAX_STATS_CARDS)
      throw new CommandError('failed', `The stats page holds ${MAX_STATS_CARDS} cards at most`)
    await checkScope(ctx, options.scope)
    const id = requested ?? ctx.ids.next()
    const card = checked({ id, ...startingStatsCard(options.kind), ...options } as StatsCard)
    await saveCards(
      ctx,
      cards.toSpliced(beforeId ? placeOf(cards, beforeId) : cards.length, 0, card),
    )
    return { statsCardId: id }
  },
})

const statsCardUpdate = defineCommand({
  id: 'stats.card.update',
  title: 'Edit stats card',
  schema: statsCardChanges
    .extend({ statsCardId })
    .refine((p) => Object.keys(p).length > 1, 'Nothing to update'),
  writes: true,
  ai: 'propose',
  async execute({ statsCardId: id, ...changes }, ctx) {
    const { cards } = await readStatsLayout(ctx.store)
    const place = placeOf(cards, id)
    const current = cards[place]!.card
    if (!current) throw new CommandError('failed', 'This card comes from a newer version of Keiko')
    const merged = Object.fromEntries(
      Object.entries({ ...current, ...changes }).filter(
        ([, value]) => value !== null && value !== undefined,
      ),
    ) as unknown as StatsCard
    if (sameJson(current as unknown as JsonValue, merged as unknown as JsonValue)) return
    if (changes.scope && !sameJson(changes.scope, current.scope ?? null))
      await checkScope(ctx, changes.scope)
    await saveCards(ctx, cards.with(place, checked(merged)))
  },
})

const statsCardMove = defineCommand({
  id: 'stats.card.move',
  title: 'Move stats card',
  schema: z.object({
    statsCardId,
    beforeId: entityId.nullable().describe('The card it goes before; null puts it last.'),
  }),
  writes: true,
  ai: 'propose',
  async execute({ statsCardId: id, beforeId }, ctx) {
    const { cards } = await readStatsLayout(ctx.store)
    const from = placeOf(cards, id)
    if (beforeId === id) return
    const others = cards.toSpliced(from, 1)
    const to = beforeId === null ? others.length : placeOf(others, beforeId)
    if (to === from) return
    await saveCards(ctx, others.toSpliced(to, 0, cards[from]!))
  },
})

const statsCardDelete = defineCommand({
  id: 'stats.card.delete',
  title: 'Remove stats card',
  schema: z.object({ statsCardId }),
  writes: true,
  ai: 'propose',
  async execute({ statsCardId: id }, ctx) {
    const { cards } = await readStatsLayout(ctx.store)
    const kept = cards.filter((card) => card.id !== id)
    if (kept.length < cards.length) await saveCards(ctx, kept)
  },
})

const statsLayoutArrange = defineCommand({
  id: 'stats.layout.arrange',
  title: 'Arrange stats page',
  schema: z.object({
    statsCardIds: z
      .array(statsCardId)
      .min(1)
      .max(MAX_STATS_CARDS)
      .refine((ids) => new Set(ids).size === ids.length, 'Each card once')
      .describe('The cards in their new order. Cards left out keep their place.'),
  }),
  writes: true,
  ai: 'propose',
  async execute({ statsCardIds }, ctx) {
    const { cards } = await readStatsLayout(ctx.store)
    const from = statsCardIds.map((id) => placeOf(cards, id))
    const places = from.toSorted((a, b) => a - b)
    if (places.join() === from.join()) return
    const next = [...cards]
    places.forEach((place, i) => (next[place] = cards[from[i]!]!))
    await saveCards(ctx, next)
  },
})

const statsLayoutSet = defineCommand({
  id: 'stats.layout.set',
  title: 'Set stats page layout',
  schema: z.object({
    cards: z
      .array(wholeStatsCard)
      .max(MAX_STATS_CARDS)
      .refine(
        (cards) => new Set(cards.map((card) => card.id)).size === cards.length,
        'Each id once',
      )
      .describe('The whole page, as stats.layout.get gives it.'),
  }),
  writes: true,
  ai: 'never',
  async execute({ cards }, ctx) {
    const { custom, cards: stored } = await readStatsLayout(ctx.store)
    const next = cards.map(checked)
    stored.forEach((card, place) => {
      if (!card.card) next.splice(place, 0, card)
    })
    const raw = (list: readonly StoredStatsCard[]) => list.map((card) => card.raw)
    if (!custom || !sameJson(raw(stored), raw(next))) await saveCards(ctx, next)
  },
})

const statsLayoutReset = defineCommand({
  id: 'stats.layout.reset',
  title: 'Reset stats page',
  writes: true,
  ai: 'propose',
  palette: { listed: false },
  async execute(_params, ctx) {
    if ((await readStatsLayout(ctx.store)).custom)
      await ctx.store.put('settings', { id: STATS_LAYOUT, value: null })
  },
})

export const commands = [
  statsCardAdd,
  statsCardUpdate,
  statsCardMove,
  statsCardDelete,
  statsLayoutArrange,
  statsLayoutSet,
  statsLayoutReset,
] as const
