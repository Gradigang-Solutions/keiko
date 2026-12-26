import { isMature, utcOffsetAt } from '@keiko/core'
import { z } from 'zod'
import { faceText, LIST_TEXT } from '../ai/views.ts'
import { cardContents } from '../content/render.ts'
import { defineQuery } from '../define.ts'
import { studyView } from '../review/queries.ts'
import { statsRanges } from '../ui/types.ts'
import { readStatsLayout } from './layout.ts'
import { cardsIn, gradedOf, retentionOf, scoped, scopeOf, statsScope, sumOf } from './queries.ts'

const statsLayoutGet = defineQuery({
  id: 'stats.layout.get',
  title: 'Stats page layout',
  async run(_params, ctx) {
    const { custom, cards } = await readStatsLayout(ctx.store)
    return { custom, cards: cards.flatMap(({ card }) => (card ? [card] : [])) }
  },
})

const MINUTE_MS = 60_000

const statsHoursGet = defineQuery({
  id: 'stats.hours.get',
  title: 'Reviews by hour of day',
  schema: z.object({ range: z.enum(statsRanges), scope: statsScope }),
  async run({ range, scope }, ctx) {
    const { view, tallies } = await scoped(ctx, range, scope)
    const byHour = Array.from({ length: 24 }, (): typeof tallies => [])
    for (const tally of tallies) {
      const local = tally.at + utcOffsetAt(tally.at, view.defaults.timeZone) * MINUTE_MS
      byHour[new Date(local).getUTCHours()]!.push(tally)
    }
    return byHour.map((list, hour) => ({
      hour,
      reviews: sumOf(list, (t) => t.reviews),
      retention: retentionOf(list),
      graded: gradedOf(list),
    }))
  },
})

const statsStagesGet = defineQuery({
  id: 'stats.stages.get',
  title: 'Cards by stage',
  schema: z.object({ scope: statsScope }),
  async run({ scope }, ctx) {
    const view = await studyView(ctx, { allCards: true })
    const counts = { new: 0, learning: 0, young: 0, mature: 0 }
    for (const card of cardsIn(view.cards, await scopeOf(ctx, view, scope))) {
      const state = view.states.get(card.id)
      if (!state || state.state === 'new') counts.new++
      else if (state.state !== 'review') counts.learning++
      else counts[isMature(state) ? 'mature' : 'young']++
    }
    return { total: counts.new + counts.learning + counts.young + counts.mature, ...counts }
  },
})

const INTERVAL_STARTS = [0, 7, 21, 60, 120, 240, 365, 730] as const

const statsIntervalsGet = defineQuery({
  id: 'stats.intervals.get',
  title: 'Cards by interval',
  schema: z.object({ scope: statsScope }),
  async run({ scope }, ctx) {
    const view = await studyView(ctx, { allCards: true })
    const intervals = cardsIn(view.cards, await scopeOf(ctx, view, scope))
      .flatMap((card) => {
        const state = view.states.get(card.id)
        return state?.state === 'review' ? [state.interval] : []
      })
      .toSorted((a, b) => a - b)
    return {
      cards: intervals.length,
      medianDays: intervals[Math.floor((intervals.length - 1) / 2)] ?? null,
      groups: INTERVAL_STARTS.map((from, i) => {
        const end = INTERVAL_STARTS[i + 1] ?? null
        return {
          fromDays: from,
          toDays: end,
          cards: intervals.filter((days) => days >= from && (end === null || days < end)).length,
        }
      }),
    }
  },
})

const statsHardestCardsGet = defineQuery({
  id: 'stats.hardestCards.get',
  title: 'Hardest cards',
  schema: z
    .object({ scope: statsScope, limit: z.number().int().min(1).max(100).optional() })
    .describe('lapses counts Again on a card in review.'),
  async run({ scope, limit = 10 }, ctx) {
    const view = await studyView(ctx, { allCards: true })
    const hardest = cardsIn(view.cards, await scopeOf(ctx, view, scope))
      .flatMap((card) => {
        const state = view.states.get(card.id)
        return state && state.state !== 'new' && state.lapses > 0 ? [{ card, state }] : []
      })
      .toSorted(
        (a, b) =>
          b.state.lapses - a.state.lapses ||
          a.state.interval - b.state.interval ||
          (a.card.id < b.card.id ? -1 : 1),
      )
      .slice(0, limit)
    const contentOf = cardContents(ctx.store, view.decks, ctx.renderer)
    return Promise.all(
      hardest.map(async ({ card, state }) => ({
        cardId: card.id,
        front: (await contentOf(card)).front,
        lapses: state.lapses,
        intervalDays: state.interval,
      })),
    )
  },
  forAi: (cards) => cards.map((card) => ({ ...card, front: faceText(card.front, LIST_TEXT) })),
})

export const queries = [
  statsLayoutGet,
  statsHoursGet,
  statsStagesGet,
  statsIntervalsGet,
  statsHardestCardsGet,
] as const
