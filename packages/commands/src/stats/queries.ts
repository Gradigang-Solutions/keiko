import {
  addDays,
  MATURE_DAYS,
  DAY_MS,
  isWithinTopic,
  ratings,
  replayReviews,
  reviewKind,
  sinceCreation,
  weekday,
  type CardRow,
  type ReviewBucketRow,
  type ReviewRating,
  type ReviewRow,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { deckPath, deckSubtree, entityId, liveTopics } from '../content/lookup.ts'
import { defineQuery, statsRangeDays, statsRanges, type StatsRange } from '../define.ts'
import { CommandError } from '../errors.ts'
import { cardContents } from '../content/render.ts'
import type { QueryContext } from '../define.ts'
import { currentStreak, studiedDays, studyView } from '../review/queries.ts'

const range = z.enum(statsRanges)
type Range = StatsRange

const statsScope = z
  .object({ deckId: entityId.optional(), topicId: entityId.optional() })
  .optional()
type StatsScope = z.infer<typeof statsScope>

/** First study day included in a range, or null for all time. */
function firstDay(view: StudyView, r: Range): string | null {
  const days = statsRangeDays(r, view.today)
  return days === null ? null : addDays(view.today, -(days - 1))
}

/**
 * Reviews counted together: one review, or a 15-minute bucket of them. Stats read tallies, so
 * unscoped ones come from the review buckets and never read every review.
 */
interface Tally {
  at: number
  reviews: number
  durationMs: number
  /** By kind (previous state, or cram), then rating. */
  counts: Record<string, Record<string, number>>
}

const tallyOf = (review: ReviewRow): Tally => ({
  at: review.at,
  reviews: 1,
  durationMs: review.durationMs,
  counts: { [reviewKind(review)]: { [review.rating]: 1 } },
})
const fromBucket = (bucket: ReviewBucketRow): Tally => ({ ...bucket, at: bucket.start })

const sumOf = (tallies: readonly Tally[], pick: (tally: Tally) => number) =>
  tallies.reduce((total, tally) => total + pick(tally), 0)
const countOf = (tally: Tally, previous: string | null, rating: string | null) => {
  let n = 0
  for (const [state, byRating] of Object.entries(tally.counts)) {
    if (previous !== null && state !== previous) continue
    for (const [r, count] of Object.entries(byRating))
      if (rating === null || r === rating) n += count
  }
  return n
}

/** Share of reviews of mature-state cards that weren't forgotten; null without such reviews. */
function retentionOf(tallies: readonly Tally[]): number | null {
  const graded = sumOf(tallies, (t) => countOf(t, 'review', null))
  return graded ? 1 - sumOf(tallies, (t) => countOf(t, 'review', 'again')) / graded : null
}

function gradeCounts(tallies: readonly Tally[]): Record<ReviewRating, number> {
  return Object.fromEntries(
    ratings.map((rating) => [rating, sumOf(tallies, (t) => countOf(t, null, rating))]),
  ) as Record<ReviewRating, number>
}

/**
 * Tallies from study day `first` on (all time when null), from the review buckets: the library's,
 * or these decks' (`deckIds`).
 */
async function bucketTallies(
  ctx: QueryContext,
  view: StudyView,
  r: Range,
  first: string | null = firstDay(view, r),
  deckIds?: readonly string[],
): Promise<Tally[]> {
  // A day of margin before the first day, for any time zone; then by study day.
  const days = first === null ? null : Math.round((view.now - Date.parse(first)) / DAY_MS) + 2
  const from = days === null ? undefined : view.now - days * DAY_MS
  const bounds = from === undefined ? {} : { from }
  const buckets: ReviewBucketRow[] = deckIds
    ? (
        await Promise.all(
          deckIds.map((deckId) =>
            ctx.store.range('deckBuckets', 'deckStart', { ...bounds, prefix: deckId }),
          ),
        )
      ).flat()
    : await ctx.store.range('reviewBuckets', 'start', bounds)
  return buckets.map(fromBucket).filter((tally) => first === null || view.dayOf(tally.at) >= first)
}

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

/**
 * Mastery as it was at `at`: each card's state replayed from its reviews and schedule changes up
 * to then, its recall then. Reads each card's history: for one topic's cards, not a library's.
 */
export async function masteryAt(
  ctx: QueryContext,
  view: StudyView,
  cards: readonly CardRow[],
  at: number,
): Promise<number> {
  if (cards.length === 0) return 0
  let sum = 0
  const ids = cards.map((card) => card.id)
  const allReviews = await ctx.store.whereMany('reviews', 'cardId', ids)
  const allChanges = await ctx.store.whereMany('scheduleChanges', 'cardId', ids)
  for (const [i, card] of cards.entries()) {
    const before = (entry: { at: number; hlc: string; index: number }) =>
      entry.at <= at && sinceCreation(card, entry)
    const reviews = allReviews[i]!.filter(before)
    const changes = allChanges[i]!.filter(before)
    const scheduler = view.schedulerOf(card.deckId)
    const state = replayReviews(scheduler, reviews, changes)
    if (state && state.state !== 'new') sum += scheduler.retrievability(state, at)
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

/**
 * The view, the scoped cards and the tallies of the range: from the review buckets without a
 * scope, else from the scoped cards' own reviews (deleted cards' too: their history counts,
 * scoped by the deck and tags the card had).
 */
async function scoped(
  ctx: QueryContext,
  r: Range,
  scope: StatsScope,
  needsCards = false,
  /** Also the tallies of the period of the same length just before the range. */
  withEarlier = false,
) {
  // Unscoped or by deck, tallies come from the review buckets: the cards are read only when asked.
  const byCard = Boolean(scope?.topicId)
  const view = await studyView(ctx, !byCard && !needsCards ? {} : { allCards: true })
  const days = statsRangeDays(r, view.today)
  const first = firstDay(view, r)
  const earliest = days === null || !withEarlier ? first : addDays(first!, -days)
  const split = (all: Tally[]) => {
    const inRange = all.filter((t) => first === null || view.dayOf(t.at) >= first)
    const earlier =
      days === null || !withEarlier ? null : all.filter((t) => view.dayOf(t.at) < first!)
    return { tallies: inRange, earlier }
  }
  const topicPaths = async () => new Map((await liveTopics(ctx.store)).map((t) => [t.id, t.path]))
  const cards = await scopedCards(view, view.cards, scope, topicPaths)
  if (!byCard) {
    const deckIds = scope?.deckId
      ? deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id)
      : undefined
    const all = await bucketTallies(ctx, view, r, earliest, deckIds)
    return { view, cards, ...split(all) }
  }
  const reviewed = await scopedCards(view, await ctx.store.all('cards'), scope, topicPaths)
  const all: Tally[] = []
  const histories = await ctx.store.whereMany(
    'reviews',
    'cardId',
    reviewed.map((card) => card.id),
  )
  for (const review of histories.flat()) {
    if (earliest === null || view.dayOf(review.at) >= earliest) all.push(tallyOf(review))
  }
  return { view, cards, ...split(all) }
}

/** A range's reviews, by time: what per-deck and per-topic stats split up. */
async function reviewsOf(ctx: QueryContext, view: StudyView, r: Range): Promise<ReviewRow[]> {
  const first = firstDay(view, r)
  const days = statsRangeDays(r, view.today)
  if (days === null) return ctx.store.all('reviews')
  const recent = await ctx.store.range('reviews', 'at', { from: view.now - (days + 1) * DAY_MS })
  return recent.filter((review) => first === null || view.dayOf(review.at) >= first)
}

const minutes = (tallies: readonly Tally[]) =>
  Math.round(sumOf(tallies, (t) => t.durationMs) / 60_000)

export const statsSummaryGet = defineQuery({
  id: 'stats.summary.get',
  title: 'Stats summary',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    // Mature cards from the per-deck counts, but for a topic: its cards are read.
    const byTopic = Boolean(scope?.topicId)
    const { view, cards, tallies, earlier } = await scoped(ctx, r, scope, byTopic, true)
    const deckIds = scope?.deckId
      ? new Set(deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id))
      : null
    const counted = byTopic
      ? []
      : (await ctx.store.all('deckCounts')).filter((row) => !deckIds || deckIds.has(row.id))
    return {
      reviews: sumOf(tallies, (t) => t.reviews),
      /** Reviews in the period of the same length just before (null for all time). */
      previousReviews: earlier === null ? null : sumOf(earlier, (t) => t.reviews),
      retention: retentionOf(tallies),
      minutes: minutes(tallies),
      learned: sumOf(tallies, (t) => countOf(t, 'new', null)),
      mature: byTopic
        ? cards.filter((card) => {
            const state = view.states.get(card.id)
            return state?.state === 'review' && state.interval >= MATURE_DAYS
          }).length
        : counted.reduce((sum, row) => sum + row.mature, 0),
      streak: currentStreak(view, await studiedDays(ctx, view)),
    }
  },
})

export const statsHeatmapGet = defineQuery({
  id: 'stats.heatmap.get',
  title: 'Review history',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    const { view, tallies } = await scoped(ctx, r, scope)
    const counts = new Map<string, number>()
    for (const tally of tallies) {
      const day = view.dayOf(tally.at)
      counts.set(day, (counts.get(day) ?? 0) + tally.reviews)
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
  schema: z.object({ range, scope: statsScope, bucket: z.enum(['day', 'week', 'month']) }),
  async run({ range: r, scope, bucket }, ctx) {
    const { view, tallies } = await scoped(ctx, r, scope)
    const start = weekStartDay[await ctx.settings.get('general.weekStart')]
    const bucketOf = (day: string) =>
      bucket === 'day'
        ? day
        : bucket === 'month'
          ? `${day.slice(0, 7)}-01`
          : addDays(day, -((weekday(day) - start + 7) % 7))
    const groups = new Map<string, Tally[]>()
    for (const tally of tallies) {
      const key = bucketOf(view.dayOf(tally.at))
      groups.set(key, [...(groups.get(key) ?? []), tally])
    }
    return [...groups]
      .toSorted((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([startDay, list]) => ({
        start: startDay,
        retention: retentionOf(list),
        reviews: sumOf(list, (t) => t.reviews),
        /** Reviews of mature-state cards, and how many were forgotten: what retention counts. */
        graded: sumOf(list, (t) => countOf(t, 'review', null)),
        forgotten: sumOf(list, (t) => countOf(t, 'review', 'again')),
      }))
  },
})

export const statsAnswersGet = defineQuery({
  id: 'stats.answers.get',
  title: 'Answer buttons',
  schema: z.object({ range, scope: statsScope }),
  async run({ range: r, scope }, ctx) {
    const { tallies } = await scoped(ctx, r, scope)
    const counts = gradeCounts(tallies)
    const total = sumOf(tallies, (t) => t.reviews)
    const share = (n: number) => (total ? n / total : 0)
    return {
      total,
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
  schema: z.object({ days: z.number().int().min(1).max(366), scope: statsScope }),
  async run({ days, scope }, ctx) {
    const ms = new Map<string, number>()
    let view: StudyView
    if (scope?.deckId || scope?.topicId) {
      // The scope's own reviews (each card's are read whole either way), from the first day asked.
      const read = await scoped(ctx, 'all', scope)
      view = read.view
      const first = addDays(view.today, -(days - 1))
      for (const tally of read.tallies) {
        const day = view.dayOf(tally.at)
        if (day >= first) ms.set(day, (ms.get(day) ?? 0) + tally.durationMs)
      }
    } else {
      view = await studyView(ctx, {})
      const from = view.now - (days + 1) * DAY_MS
      for (const bucket of await ctx.store.range('reviewBuckets', 'start', { from })) {
        const day = view.dayOf(bucket.start)
        ms.set(day, (ms.get(day) ?? 0) + bucket.durationMs)
      }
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
    // Cards and schedules for mastery; the reviews from each deck's buckets.
    const view = await studyView(ctx, { allCards: true })
    return (
      await Promise.all(
        [...view.decks.values()].map(async (deck) => {
          const cards = view.cards.filter((card) => card.deckId === deck.id)
          const tallies = await bucketTallies(ctx, view, r, undefined, [deck.id])
          return {
            deckId: deck.id,
            name: deck.name,
            path: deckPath(view.decks, deck.id),
            cards: cards.length,
            reviews: sumOf(tallies, (t) => t.reviews),
            retention: retentionOf(tallies),
            minutes: minutes(tallies),
            /** Share of its cards that are mature (0–1; 0 without cards). */
            mature: cards.length
              ? cards.filter((card) => {
                  const state = view.states.get(card.id)
                  return state?.state === 'review' && state.interval >= MATURE_DAYS
                }).length / cards.length
              : 0,
            mastery: masteryOf(view, cards),
          }
        }),
      )
    ).toSorted((a, b) => a.path.localeCompare(b.path))
  },
})

export const statsByTopicGet = defineQuery({
  id: 'stats.byTopic.get',
  title: 'Stats by topic',
  schema: z.object({ range, sort: z.enum(['weakest', 'name']) }),
  async run({ range: r, sort }, ctx) {
    const view = await studyView(ctx, { allCards: true })
    const recent = await reviewsOf(ctx, view, r)
    // Reviews of deleted cards count too, under the tags the card had.
    const everyCard = await ctx.store.all('cards')
    const rows = (await liveTopics(ctx.store)).map((topic) => {
      const within = (card: CardRow) => card.tags.some((tag) => isWithinTopic(tag, topic.path))
      const cards = view.cards.filter(within)
      const ids = new Set(everyCard.filter(within).map((card) => card.id))
      const reviews = recent.filter((review) => ids.has(review.cardId))
      return {
        topicId: topic.id,
        path: topic.path,
        cards: cards.length,
        reviews: reviews.length,
        retention: retentionOf(reviews.map(tallyOf)),
        /** Forgotten answers, learning steps included, crammed ones not. */
        lapses: reviews.filter(
          (review) => review.rating === 'again' && reviewKind(review) !== 'cram',
        ).length,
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
    const view = await studyView(ctx, { allCards: true })
    const topic = (await liveTopics(ctx.store)).find((t) => t.id === topicId)
    if (!topic) throw new CommandError('notFound', `No topic ${topicId}`)
    const first = addDays(view.today, -(days - 1))
    const inTopic = view.cards.filter((card) =>
      card.tags.some((tag) => isWithinTopic(tag, topic.path)),
    )
    const histories = await ctx.store.whereMany(
      'reviews',
      'cardId',
      inTopic.map((card) => card.id),
    )
    const rows = inTopic.map((card, i) => ({ card, reviews: histories[i]! }))
    const weakest = rows
      .map(({ card, reviews }) => {
        // Every forgotten answer, learning steps included, but not crammed ones.
        const lapses = reviews.filter(
          (review) =>
            review.rating === 'again' &&
            reviewKind(review) !== 'cram' &&
            view.dayOf(review.at) >= first,
        )
        return {
          card,
          lapses: lapses.length,
          lastLapseAt: lapses.length ? Math.max(...lapses.map((review) => review.at)) : null,
        }
      })
      .filter((row) => row.lapses > 0)
      .toSorted((a, b) => b.lapses - a.lapses || (b.lastLapseAt ?? 0) - (a.lastLapseAt ?? 0))
      .slice(0, 10)
    // Only the ten shown are rendered.
    const contentOf = cardContents(ctx.store, view.decks)
    return Promise.all(
      weakest.map(async ({ card, lapses, lastLapseAt }) => ({
        cardId: card.id,
        front: (await contentOf(card)).front,
        lapses,
        lastLapseAt,
      })),
    )
  },
})
