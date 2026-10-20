import {
  addDays,
  daysBetween,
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
/**
 * How many answers on cards in review (mature-state) there are: what retention is the share of.
 * Every figure of retention comes with it, so a small sample doesn't read as meaningful.
 */
function gradedOf(tallies: readonly Tally[]): number {
  return sumOf(tallies, (t) => countOf(t, 'review', null))
}

function retentionOf(tallies: readonly Tally[]): number | null {
  const graded = gradedOf(tallies)
  return graded ? 1 - sumOf(tallies, (t) => countOf(t, 'review', 'again')) / graded : null
}

function gradeCounts(tallies: readonly Tally[]): Record<ReviewRating, number> {
  return Object.fromEntries(
    ratings.map((rating) => [rating, sumOf(tallies, (t) => countOf(t, null, rating))]),
  ) as Record<ReviewRating, number>
}

/**
 * Tallies from study day `first` on (all time when null), from the review buckets: the library's,
 * these decks' (`deckIds`) or a topic's (`topicPath`).
 */
async function bucketTallies(
  ctx: QueryContext,
  view: StudyView,
  r: Range,
  first: string | null = firstDay(view, r),
  { deckIds, topicPath }: { deckIds?: readonly string[]; topicPath?: string } = {},
): Promise<Tally[]> {
  // A day of margin before the first day, for any time zone; then by study day.
  const days = first === null ? null : Math.round((view.now - Date.parse(first)) / DAY_MS) + 2
  const from = days === null ? undefined : view.now - days * DAY_MS
  const bounds = from === undefined ? {} : { from }
  const buckets: ReviewBucketRow[] =
    topicPath !== undefined
      ? await ctx.store.range('topicBuckets', 'pathStart', { ...bounds, prefix: topicPath })
      : deckIds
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
 * Mastery as it was at `at`: each card's state then, its recall then. A card whose schedule
 * nothing has changed since (no scheduled review or schedule change after `at`: answers that
 * don't reschedule never change it) had the state it has now; the others' history is replayed
 * up to then.
 */
export async function masteryAt(
  ctx: QueryContext,
  view: StudyView,
  cards: readonly CardRow[],
  at: number,
): Promise<number> {
  if (cards.length === 0) return 0
  let sum = 0
  const changed: CardRow[] = []
  for (const card of cards) {
    const lastAt = view.lastAtOf(card.id)
    // Unknown (a row the view didn't load) counts as changed: replayed.
    if (lastAt === undefined || (lastAt !== null && lastAt > at)) {
      changed.push(card)
      continue
    }
    const state = view.states.get(card.id) ?? null
    if (state && state.state !== 'new') {
      sum += view.schedulerOf(card.deckId).retrievability(state, at)
    }
  }
  const ids = changed.map((card) => card.id)
  const allReviews = await ctx.store.whereMany('reviews', 'cardId', ids)
  const allChanges = await ctx.store.whereMany('scheduleChanges', 'cardId', ids)
  for (const [i, card] of changed.entries()) {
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

/** What a scope names, checked: its decks (the deck and those under it) and its topic's path. */
async function scopeOf(ctx: QueryContext, view: StudyView, scope: StatsScope) {
  let deckIds: string[] | undefined
  let topicPath: string | undefined
  if (scope?.deckId) {
    if (!view.decks.has(scope.deckId)) throw new CommandError('notFound', `No deck ${scope.deckId}`)
    deckIds = deckSubtree([...view.decks.values()], scope.deckId).map((d) => d.id)
  }
  if (scope?.topicId) {
    const topic = await ctx.store.get('topics', scope.topicId)
    if (!topic || topic.deleted) throw new CommandError('notFound', `No topic ${scope.topicId}`)
    topicPath = topic.path
  }
  return { deckIds, topicPath }
}

/** The cards a scope holds, among `from`. */
function cardsIn(
  from: readonly CardRow[],
  {
    deckIds,
    topicPath,
  }: { deckIds?: readonly string[] | undefined; topicPath?: string | undefined },
) {
  const decks = deckIds && new Set(deckIds)
  return from.filter(
    (card) =>
      (!decks || decks.has(card.deckId)) &&
      (topicPath === undefined || card.tags.some((tag) => isWithinTopic(tag, topicPath))),
  )
}

/**
 * The view, the scoped cards (when asked) and the tallies of the range (`scopeTallies`).
 */
async function scoped(
  ctx: QueryContext,
  r: Range,
  scope: StatsScope,
  needsCards = false,
  /** Also the tallies of the period of the same length just before the range. */
  withEarlier = false,
) {
  // The scope's live cards are read only when asked; the tallies never need them.
  const view = await studyView(ctx, needsCards ? { allCards: true } : {})
  const days = statsRangeDays(r, view.today)
  const first = firstDay(view, r)
  const earliest = days === null || !withEarlier ? first : addDays(first!, -days)
  const where = await scopeOf(ctx, view, scope)
  const all = await scopeTallies(ctx, view, r, earliest, where)
  const inRange = all.filter((t) => first === null || view.dayOf(t.at) >= first)
  const earlier =
    days === null || !withEarlier ? null : all.filter((t) => view.dayOf(t.at) < first!)
  const cards = needsCards ? cardsIn(view.cards, where) : []
  return { view, cards, tallies: inRange, earlier }
}

/**
 * A scope's tallies from study day `first` on: from the review buckets (the library's, its
 * decks', its topic's), or, for a deck and a topic at once (buckets split one way or the other),
 * from the reviews of the cards in both (deleted cards' too, by the deck and tags they had).
 */
async function scopeTallies(
  ctx: QueryContext,
  view: StudyView,
  r: Range,
  first: string | null,
  where: { deckIds?: string[] | undefined; topicPath?: string | undefined },
): Promise<Tally[]> {
  const { deckIds, topicPath } = where
  if (!deckIds || topicPath === undefined) {
    return bucketTallies(ctx, view, r, first, {
      ...(deckIds ? { deckIds } : {}),
      ...(topicPath !== undefined ? { topicPath } : {}),
    })
  }
  const reviewed = cardsIn(await ctx.store.all('cards'), where)
  const histories = await ctx.store.whereMany(
    'reviews',
    'cardId',
    reviewed.map((card) => card.id),
  )
  return histories
    .flat()
    .filter((review) => first === null || view.dayOf(review.at) >= first)
    .map(tallyOf)
}

/** How many reviews buckets hold. */
const reviewsIn = (buckets: readonly { reviews: number }[]) =>
  buckets.reduce((sum, bucket) => sum + bucket.reviews, 0)

const minutes = (tallies: readonly Tally[]) =>
  Math.round(sumOf(tallies, (t) => t.durationMs) / 60_000)

/**
 * Minutes a day on average, from the first study day the tallies hold to today: a range longer
 * than the time studied isn't averaged over days before studying started. 0 without tallies.
 */
function minutesPerDay(view: StudyView, tallies: readonly Tally[]): number {
  if (tallies.length === 0) return 0
  const first = tallies.reduce((day, t) => {
    const d = view.dayOf(t.at)
    return d < day ? d : day
  }, view.today)
  const days = daysBetween(first, view.today) + 1
  return Math.round(sumOf(tallies, (t) => t.durationMs) / 60_000 / days)
}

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
      /** The answers retention rests on (see `gradedOf`). */
      graded: gradedOf(tallies),
      minutes: minutes(tallies),
      /** See `minutesPerDay`. */
      minutesPerDay: minutesPerDay(view, tallies),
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
    // Each study day's reviews, and the time they took.
    const days = new Map<string, { count: number; durationMs: number }>()
    for (const tally of tallies) {
      const day = view.dayOf(tally.at)
      const sum = days.get(day) ?? { count: 0, durationMs: 0 }
      days.set(day, {
        count: sum.count + tally.reviews,
        durationMs: sum.durationMs + tally.durationMs,
      })
    }
    return [...days]
      .map(([date, sum]) => ({ date, ...sum }))
      .toSorted((a, b) => (a.date < b.date ? -1 : 1))
  },
})

/** What a period's reviews come to: the Stats page's figures, and the answer buttons pressed. */
function figuresOf(tallies: readonly Tally[]) {
  const reviews = sumOf(tallies, (t) => t.reviews)
  return {
    reviews,
    retention: retentionOf(tallies),
    /** The answers retention rests on (see `gradedOf`). */
    graded: gradedOf(tallies),
    minutes: minutes(tallies),
    /** Seconds per review; null without reviews. */
    seconds: reviews ? Math.round(sumOf(tallies, (t) => t.durationMs) / reviews / 100) / 10 : null,
    learned: sumOf(tallies, (t) => countOf(t, 'new', null)),
    grades: gradeCounts(tallies),
  }
}

/**
 * A range's figures for a scope, and the same for the period of the same length just before it
 * (null for all time): what Explain a trend compares (`ai.stats.explain`).
 */
export async function periodFigures(ctx: QueryContext, r: Range, scope: StatsScope) {
  const { tallies, earlier } = await scoped(ctx, r, scope, false, true)
  return { current: figuresOf(tallies), previous: earlier === null ? null : figuresOf(earlier) }
}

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
        graded: gradedOf(list),
        forgotten: sumOf(list, (t) => countOf(t, 'review', 'again')),
        minutes: minutes(list),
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
      // The scope's tallies from the first day asked.
      view = await studyView(ctx, {})
      const first = addDays(view.today, -(days - 1))
      const where = await scopeOf(ctx, view, scope)
      for (const tally of await scopeTallies(ctx, view, 'all', first, where)) {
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
          const tallies = await bucketTallies(ctx, view, r, undefined, { deckIds: [deck.id] })
          return {
            deckId: deck.id,
            name: deck.name,
            path: deckPath(view.decks, deck.id),
            cards: cards.length,
            reviews: sumOf(tallies, (t) => t.reviews),
            retention: retentionOf(tallies),
            /** The answers retention rests on (see `gradedOf`). */
            graded: gradedOf(tallies),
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
    // Each topic's reviews from its buckets (deleted cards' too, under the tags they had).
    const rows = await Promise.all(
      (await liveTopics(ctx.store)).map(async (topic) => {
        const cards = view.cards.filter((card) =>
          card.tags.some((tag) => isWithinTopic(tag, topic.path)),
        )
        const tallies = await bucketTallies(ctx, view, r, undefined, { topicPath: topic.path })
        return {
          topicId: topic.id,
          path: topic.path,
          cards: cards.length,
          reviews: sumOf(tallies, (t) => t.reviews),
          retention: retentionOf(tallies),
          /** The answers retention rests on (see `gradedOf`). */
          graded: gradedOf(tallies),
          /** Forgotten answers, learning steps included, crammed ones not. */
          lapses: sumOf(tallies, (t) => countOf(t, null, 'again') - countOf(t, 'cram', 'again')),
          mastery: masteryOf(view, cards),
        }
      }),
    )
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
    // The topic's whole history, or the library's reviews of those days (by the time index, a
    // day of margin for any zone): whichever holds fewer, as the buckets count them.
    const from = Date.parse(first) - DAY_MS
    const ofPeriod = reviewsIn(await ctx.store.range('reviewBuckets', 'start', { from }))
    const ofTopic = reviewsIn(
      await ctx.store.range('topicBuckets', 'pathStart', { prefix: topic.path }),
    )
    const recent = new Map<string, ReviewRow[]>()
    const read =
      ofTopic <= ofPeriod
        ? (
            await ctx.store.whereMany(
              'reviews',
              'cardId',
              inTopic.map((card) => card.id),
            )
          ).flat()
        : await ctx.store.range('reviews', 'at', { from })
    for (const review of read) {
      const list = recent.get(review.cardId)
      if (list) list.push(review)
      else recent.set(review.cardId, [review])
    }
    const rows = inTopic.map((card) => ({ card, reviews: recent.get(card.id) ?? [] }))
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
