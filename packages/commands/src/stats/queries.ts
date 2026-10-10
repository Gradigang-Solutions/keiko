import {
  addDays,
  isWithinTopic,
  weekday,
  type CardRow,
  type ReviewRow,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { deckPath, deckSubtree, entityId, liveTopics } from '../content/lookup.ts'
import { defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  currentStreak,
  gradeCounts,
  retentionOf,
  studiedDays,
  studyView,
} from '../review/queries.ts'

const range = z.enum(['1m', '3m', '1y', 'all'])
type Range = z.infer<typeof range>
const rangeDays: Record<Range, number | null> = { '1m': 30, '3m': 90, '1y': 365, all: null }

const statsScope = z
  .object({ deckId: entityId.optional(), topicId: entityId.optional() })
  .optional()
type StatsScope = z.infer<typeof statsScope>

/** First study day included in a range, or null for all time. */
function firstDay(view: StudyView, r: Range): string | null {
  const days = rangeDays[r]
  return days === null ? null : addDays(view.today, -(days - 1))
}

function inRange(view: StudyView, r: Range) {
  const first = firstDay(view, r)
  return (review: ReviewRow) => first === null || view.dayOf(review.at) >= first
}

/** Interval (days) from which a card counts as mature. */
const MATURE_DAYS = 21

/** Mastery 0–100: mean probability of recall right now; never-reviewed cards count as 0. */
export function masteryOf(view: StudyView, cards: readonly CardRow[]): number {
  if (cards.length === 0) return 0
  let sum = 0
  for (const card of cards) {
    const state = view.states.get(card.id) ?? null
    if (state && state.state !== 'new')
      sum += view.schedulerOf(card.deckId).retrievability(state, view.now)
  }
  return Math.round((100 * sum) / cards.length)
}

async function scopedCards(
  view: StudyView,
  from: readonly CardRow[],
  scope: StatsScope,
  topicPaths: () => Promise<Map<string, string>>,
) {
  let cards = [...from]
  if (scope?.deckId) {
    if (!view.decks.has(scope.deckId)) throw new CommandError('notFound', `No deck ${scope.deckId}`)
    const ids = new Set(deckSubtree([...view.decks.values()], scope.deckId).map((d) => d.id))
    cards = cards.filter((card) => ids.has(card.deckId))
  }
  if (scope?.topicId) {
    const path = (await topicPaths()).get(scope.topicId)
    if (!path) throw new CommandError('notFound', `No topic ${scope.topicId}`)
    cards = cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, path)))
  }
  return cards
}

/** The view, the scoped cards and their reviews within the range. */
async function scoped(ctx: Parameters<typeof studyView>[0], r: Range, scope: StatsScope) {
  const view = await studyView(ctx)
  const topicPaths = async () => new Map((await liveTopics(ctx.store)).map((t) => [t.id, t.path]))
  const cards = await scopedCards(view, view.cards, scope, topicPaths)
  // Reviews of deleted cards are history too (like the streak): scoped by the deck and tags
  // the card had.
  const reviewed = await scopedCards(view, await ctx.store.all('cards'), scope, topicPaths)
  const ids = new Set(reviewed.map((card) => card.id))
  const reviews = view.reviews.filter((review) => ids.has(review.cardId)).filter(inRange(view, r))
  return { view, cards, reviews }
}

const minutes = (reviews: readonly ReviewRow[]) =>
  Math.round(reviews.reduce((sum, r) => sum + r.durationMs, 0) / 60_000)

export const statsSummaryGet = defineQuery({
  id: 'stats.summary.get',
  title: 'Stats summary',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    const { view, cards, reviews } = await scoped(ctx, r, scope)
    return {
      reviews: reviews.length,
      retention: retentionOf(reviews),
      minutes: minutes(reviews),
      learned: reviews.filter((review) => review.previousState === 'new').length,
      mature: cards.filter((card) => {
        const state = view.states.get(card.id)
        return state?.state === 'review' && state.interval >= MATURE_DAYS
      }).length,
      streak: currentStreak(view, studiedDays(view)),
    }
  },
})

export const statsHeatmapGet = defineQuery({
  id: 'stats.heatmap.get',
  title: 'Review history',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    const { view, reviews } = await scoped(ctx, r, scope)
    const counts = new Map<string, number>()
    for (const review of reviews) {
      const day = view.dayOf(review.at)
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
    return [...counts]
      .map(([date, count]) => ({ date, count }))
      .toSorted((a, b) => (a.date < b.date ? -1 : 1))
  },
})

const weekStartDay = { sunday: 0, monday: 1, saturday: 6 } as const

export const statsRetentionGet = defineQuery({
  id: 'stats.retention.get',
  title: 'Retention trend',
  schema: z.object({ range, scope: statsScope, bucket: z.enum(['week', 'month']) }),
  async run({ range: r, scope, bucket }, ctx) {
    const { view, reviews } = await scoped(ctx, r, scope)
    const start = weekStartDay[await ctx.settings.get('general.weekStart')]
    const bucketOf = (day: string) =>
      bucket === 'month' ? `${day.slice(0, 7)}-01` : addDays(day, -((weekday(day) - start + 7) % 7))
    const buckets = new Map<string, ReviewRow[]>()
    for (const review of reviews) {
      const key = bucketOf(view.dayOf(review.at))
      buckets.set(key, [...(buckets.get(key) ?? []), review])
    }
    return [...buckets]
      .toSorted((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([startDay, list]) => ({
        start: startDay,
        retention: retentionOf(list),
        reviews: list.length,
      }))
  },
})

export const statsAnswersGet = defineQuery({
  id: 'stats.answers.get',
  title: 'Answer buttons',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    const { reviews } = await scoped(ctx, r, scope)
    const counts = gradeCounts(reviews)
    const share = (n: number) => (reviews.length ? n / reviews.length : 0)
    return {
      total: reviews.length,
      again: share(counts.again),
      hard: share(counts.hard),
      good: share(counts.good),
      easy: share(counts.easy),
    }
  },
})

export const statsTimeGet = defineQuery({
  id: 'stats.time.get',
  title: 'Time studied',
  schema: z.object({ days: z.number().int().min(1).max(366) }),
  async run({ days }, ctx) {
    const view = await studyView(ctx)
    const ms = new Map<string, number>()
    for (const review of view.reviews) {
      const day = view.dayOf(review.at)
      ms.set(day, (ms.get(day) ?? 0) + review.durationMs)
    }
    return Array.from({ length: days }, (_, i) => {
      const date = addDays(view.today, i - days + 1)
      return { date, minutes: Math.round((ms.get(date) ?? 0) / 60_000) }
    })
  },
})

export const statsByDeckGet = defineQuery({
  id: 'stats.byDeck.get',
  title: 'Stats by deck',
  schema: z.object({ range }),
  async run({ range: r }, ctx) {
    const view = await studyView(ctx)
    const recent = view.reviews.filter(inRange(view, r))
    return [...view.decks.values()]
      .map((deck) => {
        const cards = view.cards.filter((card) => card.deckId === deck.id)
        const ids = new Set(cards.map((card) => card.id))
        const reviews = recent.filter((review) => ids.has(review.cardId))
        return {
          deckId: deck.id,
          name: deck.name,
          path: deckPath(view.decks, deck.id),
          cards: cards.length,
          reviews: reviews.length,
          retention: retentionOf(reviews),
          mastery: masteryOf(view, cards),
        }
      })
      .toSorted((a, b) => a.path.localeCompare(b.path))
  },
})

export const statsByTopicGet = defineQuery({
  id: 'stats.byTopic.get',
  title: 'Stats by topic',
  schema: z.object({ range, sort: z.enum(['weakest', 'name']) }),
  async run({ range: r, sort }, ctx) {
    const view = await studyView(ctx)
    const recent = view.reviews.filter(inRange(view, r))
    const rows = (await liveTopics(ctx.store)).map((topic) => {
      const cards = view.cards.filter((card) =>
        card.tags.some((tag) => isWithinTopic(tag, topic.path)),
      )
      const ids = new Set(cards.map((card) => card.id))
      const reviews = recent.filter((review) => ids.has(review.cardId))
      return {
        topicId: topic.id,
        path: topic.path,
        cards: cards.length,
        reviews: reviews.length,
        retention: retentionOf(reviews),
        mastery: masteryOf(view, cards),
      }
    })
    return rows.toSorted((a, b) =>
      sort === 'weakest'
        ? a.mastery - b.mastery || a.path.localeCompare(b.path)
        : a.path.localeCompare(b.path),
    )
  },
})

export const topicWeakSpotsGet = defineQuery({
  id: 'topic.weakSpots.get',
  title: 'Weak spots',
  schema: z.object({ topicId: entityId, days: z.number().int().min(1).max(365).optional() }),
  async run({ topicId, days = 30 }, ctx) {
    const view = await studyView(ctx)
    const topic = (await liveTopics(ctx.store)).find((t) => t.id === topicId)
    if (!topic) throw new CommandError('notFound', `No topic ${topicId}`)
    const first = addDays(view.today, -(days - 1))
    return view.cards
      .filter((card) => card.tags.some((tag) => isWithinTopic(tag, topic.path)))
      .map((card) => {
        const lapses = (view.reviewsByCard.get(card.id) ?? []).filter(
          (review) => review.rating === 'again' && view.dayOf(review.at) >= first,
        )
        return {
          cardId: card.id,
          front: card.front,
          lapses: lapses.length,
          lastLapseAt: lapses.length ? Math.max(...lapses.map((review) => review.at)) : null,
        }
      })
      .filter((row) => row.lapses > 0)
      .toSorted((a, b) => b.lapses - a.lapses || (b.lastLapseAt ?? 0) - (a.lastLapseAt ?? 0))
      .slice(0, 10)
  },
})
