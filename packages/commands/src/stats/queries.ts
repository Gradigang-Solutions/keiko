import {
  addDays,
  answerIs,
  daysBetween,
  DAY_MS,
  isMature,
  isWithinTopic,
  ratings,
  replayReviews,
  retentionOf as retention,
  readReviewKinds,
  reviewKind,
  type ReviewKind,
  sinceCreation,
  WEAK_SPOT_DAYS,
  weakSpotsOf,
  weekday,
  type AnswerTerm,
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
import { faceText, LIST_TEXT } from '../ai/views.ts'
import {
  asksPage,
  asPage,
  compareIds,
  compareText,
  pageOf,
  pageParams,
  type Page,
  type PageOrder,
} from '../paging.ts'
import { cardContents } from '../content/render.ts'
import type { QueryContext } from '../define.ts'
import { currentStreak, studiedDays, studyView } from '../review/queries.ts'
import { weekStartDay } from '../settings/catalog.ts'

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

const tallyOf = (review: ReviewRow, kinds: ReadonlyMap<string, ReviewKind>): Tally => ({
  at: review.at,
  reviews: 1,
  durationMs: review.durationMs,
  counts: { [reviewKind(review, kinds)]: { [review.rating]: 1 } },
})
const fromBucket = (bucket: ReviewBucketRow): Tally => ({ ...bucket, at: bucket.start })

const sumOf = (tallies: readonly Tally[], pick: (tally: Tally) => number) =>
  tallies.reduce((total, tally) => total + pick(tally), 0)
/** A tally's answers that count as `term` (`answerIs`), or that have `rating`. */
const countOf = (tally: Tally, which: { term: AnswerTerm } | { rating: ReviewRating }) => {
  let n = 0
  for (const [kind, byRating] of Object.entries(tally.counts)) {
    for (const [r, count] of Object.entries(byRating))
      if ('term' in which ? answerIs(which.term, kind, r) : r === which.rating) n += count
  }
  return n
}
/** How many of the tallies' answers count as `term` (`answerIs`). */
const termOf = (tallies: readonly Tally[], term: AnswerTerm) =>
  sumOf(tallies, (t) => countOf(t, { term }))

/**
 * How many answers on cards in review there are: what retention is the share of. Every figure of
 * retention comes with it, so a small sample doesn't read as meaningful.
 */
function gradedOf(tallies: readonly Tally[]): number {
  return termOf(tallies, 'graded')
}

/** The tallies' retention (`retentionOf`). */
function retentionOf(tallies: readonly Tally[]): number | null {
  return retention(gradedOf(tallies), termOf(tallies, 'lapse'))
}

function gradeCounts(tallies: readonly Tally[]): Record<ReviewRating, number> {
  return Object.fromEntries(
    ratings.map((rating) => [rating, sumOf(tallies, (t) => countOf(t, { rating }))]),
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
  const reviews = histories
    .flat()
    .filter((review) => first === null || view.dayOf(review.at) >= first)
  const kinds = await readReviewKinds(ctx.store, reviews)
  return reviews.map((review) => tallyOf(review, kinds))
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
      /** New cards first answered (`answerIs('learned')`). */
      learned: termOf(tallies, 'learned'),
      /** How many of its cards are mature (`isMature`). */
      mature: byTopic
        ? cards.filter((card) => isMature(view.states.get(card.id))).length
        : counted.reduce((sum, row) => sum + row.mature, 0),
      streak: currentStreak(view, await studiedDays(ctx, view)),
    }
  },
})

export const statsHeatmapGet = defineQuery({
  id: 'stats.heatmap.get',
  title: 'Review history',
  schema: z.object({
    range,
    scope: statsScope,
    /**
     * Every study day of the range, today included, one without reviews at zero (not for all
     * time); without it, only the days with reviews.
     */
    filled: z.boolean().optional(),
  }),
  async run({ range: r, scope, filled = false }, ctx) {
    const { view, tallies } = await scoped(ctx, r, scope)
    // Each study day's reviews, and the time they took.
    const days = new Map<string, { count: number; durationMs: number }>()
    const first = filled ? firstDay(view, r) : null
    for (let day = first; day !== null && day <= view.today; day = addDays(day, 1)) {
      days.set(day, { count: 0, durationMs: 0 })
    }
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
    learned: termOf(tallies, 'learned'),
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
        /** Answers on cards in review, and how many were lapses: what retention counts. */
        graded: gradedOf(list),
        forgotten: termOf(list, 'lapse'),
        minutes: minutes(list),
      }))
  },
})

/** The days Home's retention counts over: the last 30 study days, against the 30 before. */
const RECENT_DAYS = 30

/**
 * Home's retention: recall of mature cards over the last 30 study days (today included), the same
 * over the 30 before, and the trend: that 30-day retention as it stood at the end of each of the
 * last 31 days (the first point is the 30 days before's, the last the current). Null where no
 * mature card was answered.
 */
export const statsRetentionRecentGet = defineQuery({
  id: 'stats.retention.recent.get',
  title: 'Recent retention',
  ai: 'never',
  async run(_params, ctx) {
    const { view, tallies } = await scoped(ctx, '3m', undefined)
    const byDay = new Map<string, Tally[]>()
    for (const tally of tallies) {
      const day = view.dayOf(tally.at)
      byDay.set(day, [...(byDay.get(day) ?? []), tally])
    }
    // The 30 days that end with `last`.
    const over = (last: string) =>
      retentionOf(
        Array.from({ length: RECENT_DAYS }, (_, i) => byDay.get(addDays(last, -i)) ?? []).flat(),
      )
    return {
      current: over(view.today),
      previous: over(addDays(view.today, -RECENT_DAYS)),
      trend: Array.from({ length: RECENT_DAYS + 1 }, (_, i) => {
        const day = addDays(view.today, i - RECENT_DAYS)
        return { day, retention: over(day) }
      }),
    }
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

/**
 * A table of stats ordered by one of its values, the smallest first (the largest with
 * `descending`), rows without a value (no retention) last either way; then by path, then id.
 */
function statsOrder<Row extends { path: string }>(
  value: (row: Row) => number | string | null,
  descending: boolean,
  idOf: (row: Row) => string,
  scope: string,
): PageOrder<Row> {
  return {
    compare(a, b) {
      const [x, y] = [value(a), value(b)]
      let order = 0
      if (x === null || y === null) order = x === y ? 0 : x === null ? 1 : -1
      else {
        order =
          typeof x === 'string' || typeof y === 'string' ? compareText(String(x), String(y)) : x - y
        if (descending) order = -order
      }
      return order || compareText(a.path, b.path) || compareIds(idOf(a), idOf(b))
    },
    // Rows are a few figures each: the cursor keeps the last one whole.
    key: (row) => row,
    scope,
  }
}

/** How Stats by deck orders its decks: by path (the default), or a column. */
const byDeckSorts = ['name', 'reviews', 'retention', 'minutes', 'mature'] as const

export const statsByDeckGet = defineQuery({
  id: 'stats.byDeck.get',
  title: 'Stats by deck',
  schema: z.object({
    range,
    sort: z
      .enum(byDeckSorts)
      .optional()
      .describe(
        'By path (name, the default), or a column: reviews, retention, minutes, mature (matureShare). Smallest first, decks without a retention last.',
      ),
    descending: z.boolean().optional().describe('The largest first.'),
    ...pageParams('decks'),
  }),
  async run(params, ctx) {
    const { range: r, sort = 'name', descending = false } = params
    // Cards and schedules for mastery; the reviews from each deck's buckets. Each deck's figures
    // include its subdecks, as `deck.list`'s do.
    const view = await studyView(ctx, { allCards: true })
    const decks = [...view.decks.values()]
    const rows = await Promise.all(
      decks.map(async (deck) => {
        const deckIds = deckSubtree(decks, deck.id).map((d) => d.id)
        const inTree = new Set(deckIds)
        const cards = view.cards.filter((card) => inTree.has(card.deckId))
        const tallies = await bucketTallies(ctx, view, r, undefined, { deckIds })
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
          /** Share of its cards that are mature (`isMature`; 0–1, 0 without cards). */
          matureShare: cards.length
            ? cards.filter((card) => isMature(view.states.get(card.id))).length / cards.length
            : 0,
          mastery: masteryOf(view, cards),
        }
      }),
    )
    type Row = (typeof rows)[number]
    const values: Record<(typeof byDeckSorts)[number], (row: Row) => number | string | null> = {
      name: (row) => row.path,
      reviews: (row) => row.reviews,
      retention: (row) => row.retention,
      minutes: (row) => row.minutes,
      mature: (row) => row.matureShare,
    }
    const order = statsOrder(
      values[sort],
      descending,
      (row) => row.deckId,
      `stats.byDeck.get:${JSON.stringify([r, sort, descending])}`,
    )
    if (!asksPage(params)) return rows.toSorted(order.compare)
    const { rows: page, paging } = pageOf(rows, order, params)
    return asPage('decks', page, paging) satisfies Page<'decks', Row>
  },
})

/** How Stats by topic orders its topics. */
const byTopicSorts = ['weakest', 'name', 'retention', 'again'] as const

export const statsByTopicGet = defineQuery({
  id: 'stats.byTopic.get',
  title: 'Stats by topic',
  schema: z.object({
    range,
    sort: z
      .enum(byTopicSorts)
      .describe(
        'weakest: the lowest mastery first; name: by path; retention or again: the smallest first. Topics without a retention last.',
      ),
    descending: z.boolean().optional().describe('The order turned round: the largest first.'),
    withCards: z.boolean().optional().describe('Only the topics with cards.'),
    ...pageParams('topics'),
  }),
  async run(params, ctx) {
    const { range: r, sort, descending = false, withCards = false } = params
    const view = await studyView(ctx, { allCards: true })
    const topics = await liveTopics(ctx.store)
    const cardsOf = new Map(
      topics.map((topic) => [
        topic.id,
        view.cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, topic.path))),
      ]),
    )
    // Each topic's reviews from its buckets (deleted cards' too, under the tags they had).
    const rows = await Promise.all(
      topics
        .filter((topic) => !withCards || cardsOf.get(topic.id)!.length > 0)
        .map(async (topic) => {
          const cards = cardsOf.get(topic.id)!
          const tallies = await bucketTallies(ctx, view, r, undefined, { topicPath: topic.path })
          return {
            topicId: topic.id,
            path: topic.path,
            cards: cards.length,
            reviews: sumOf(tallies, (t) => t.reviews),
            retention: retentionOf(tallies),
            /** The answers retention rests on (see `gradedOf`). */
            graded: gradedOf(tallies),
            /** Its Again answers (`answerIs('again')`: learning steps included, cramming not). */
            again: termOf(tallies, 'again'),
            mastery: masteryOf(view, cards),
          }
        }),
    )
    type Row = (typeof rows)[number]
    const values: Record<(typeof byTopicSorts)[number], (row: Row) => number | string | null> = {
      weakest: (row) => row.mastery,
      name: (row) => row.path,
      retention: (row) => row.retention,
      again: (row) => row.again,
    }
    const order = statsOrder(
      values[sort],
      descending,
      (row) => row.topicId,
      `stats.byTopic.get:${JSON.stringify([r, sort, descending, withCards])}`,
    )
    if (!asksPage(params)) return rows.toSorted(order.compare)
    const { rows: page, paging } = pageOf(rows, order, params)
    return asPage('topics', page, paging) satisfies Page<'topics', Row>
  },
})

/** How many weak spots the topic page shows (`weakSpotsOf`'s first). */
const WEAK_SPOTS_SHOWN = 10

export const topicWeakSpotsGet = defineQuery({
  id: 'topic.weakSpots.get',
  title: 'Weak spots',
  schema: z.object({ topicId: entityId, days: z.number().int().min(1).max(365).optional() }),
  async run({ topicId, days = WEAK_SPOT_DAYS }, ctx) {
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
    const cards = new Map(inTopic.map((card) => [card.id, card]))
    const weakest = weakSpotsOf(read, {
      first,
      dayOf: (at) => view.dayOf(at),
      has: (cardId) => cards.has(cardId),
    }).slice(0, WEAK_SPOTS_SHOWN)
    // Only the ones shown are rendered.
    const contentOf = cardContents(ctx.store, view.decks)
    return Promise.all(
      weakest.map(async ({ cardId, again, lastAgainAt }) => ({
        cardId,
        front: (await contentOf(cards.get(cardId)!)).front,
        /** Its Again answers in the period (`answerIs('again')`), and the last one's time. */
        again,
        lastAgainAt,
      })),
    )
  },
  /** Each card's question as plain text. */
  forAi: (cards) => cards.map((card) => ({ ...card, front: faceText(card.front, LIST_TEXT) })),
})
