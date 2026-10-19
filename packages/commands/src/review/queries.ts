import {
  DAY_MS,
  addDays,
  buildDailyQueue,
  byReplayOrder,
  decksRescheduled,
  ratings,
  readSchedulingInputs,
  studyDayStart,
  reviewKind,
  utcOffsetAt,
  weekday,
  type ReviewRating,
  type ReviewRow,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { deckSubtree, entityId, noCard } from '../content/lookup.ts'
import { defineQuery, type QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { validateParams } from '../validate.ts'
import {
  activeSession,
  cardsInScope,
  loadSessionView,
  loadStudyView,
  progressOf,
  type StudyWindow,
} from './load.ts'

/** The study view for a query: every review by default (stats, history), or a window. */
export function studyView(ctx: QueryContext, window: StudyWindow = 'all'): Promise<StudyView> {
  return loadStudyView(ctx.store, ctx.settings, ctx.now, ctx.timeZone, window)
}

const deckScope = z.object({ deckId: entityId.optional() }).optional()
/** A deck's cards, or a topic's (with its subtopics'). */
const forecastScope = z
  .object({ deckId: entityId.optional(), topicId: entityId.optional() })
  .optional()
const scopeOf = (scope: { deckId?: string | undefined } | undefined) =>
  scope?.deckId ? ({ kind: 'deck', deckId: scope.deckId } as const) : ({ kind: 'all' } as const)

const DEFAULT_SECONDS_PER_CARD = 10

export const reviewQueueGet = defineQuery({
  id: 'review.queue.get',
  title: 'Due today',
  schema: z.object({ scope: deckScope }),
  async run({ scope }, ctx) {
    // Home shows this for every deck: today's cards, from the due and new-card indexes.
    const view = await studyView(ctx, { today: true, scope: scopeOf(scope) })
    const order = scope?.deckId ? view.settingsOf(scope.deckId).order : 'reviewsFirst'
    const { counts } = buildDailyQueue(view, cardsInScope(view, scopeOf(scope)), order)
    // Time per card over the last 30 days, from the review buckets.
    const buckets = await ctx.store.range('reviewBuckets', 'start', { from: ctx.now - 30 * DAY_MS })
    const reviewed = buckets.reduce((sum, b) => sum + b.reviews, 0)
    const seconds = reviewed
      ? buckets.reduce((sum, b) => sum + b.durationMs, 0) / reviewed / 1000
      : DEFAULT_SECONDS_PER_CARD
    const total = counts.review + counts.learning + counts.new
    return { ...counts, total, estimatedMinutes: Math.ceil((total * seconds) / 60) }
  },
})

export const reviewForecastGet = defineQuery({
  id: 'review.forecast.get',
  title: 'Upcoming reviews',
  schema: z.object({ days: z.number().int().min(1).max(365), scope: forecastScope }),
  async run({ days, scope }, ctx) {
    // The schedules due before the window ends (overdue ones count today): never every card.
    const view = await studyView(ctx, {})
    let deckIds: Set<string> | null = null
    if (scope?.deckId) {
      if (!view.decks.has(scope.deckId))
        throw new CommandError('notFound', `No deck ${scope.deckId}`)
      deckIds = new Set(deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id))
    }
    let topicPath: string | null = null
    if (scope?.topicId) {
      const topic = await ctx.store.get('topics', scope.topicId)
      if (!topic || topic.deleted) throw new CommandError('notFound', `No topic ${scope.topicId}`)
      topicPath = topic.path
    }
    const end = studyDayStart(
      addDays(view.today, days),
      view.defaults.timeZone,
      view.defaults.dayStart,
    )
    const counts = new Map<string, number>()
    for (const row of await ctx.store.range('schedules', 'due', { to: end })) {
      // `due` (with a cram session's hold: a held card comes back when the hold ends) is null for
      // a suspended or deleted card; a forgotten one is new again.
      if (row.due === null || !row.state || row.state.state === 'new') continue
      if (deckIds && !deckIds.has(row.deckId)) continue
      // A card's row lists each topic path its tags reach: a topic's cards and its subtopics'.
      if (topicPath !== null && !row.topics.includes(topicPath)) continue
      const day = row.due <= view.now ? view.today : view.dayOf(row.due)
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
    return Array.from({ length: days }, (_, i) => {
      const date = addDays(view.today, i)
      return { date, count: counts.get(date) ?? 0 }
    })
  },
})

export const reviewIntervalsGet = defineQuery({
  id: 'review.intervals.get',
  title: 'Next intervals for a card',
  ai: 'never',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    // Shown for every card: the card and its schedule are all it needs.
    const view = await studyView(ctx, { cardIds: [cardId] })
    const card = view.cards.find((c) => c.id === cardId)
    if (!card) throw await noCard(ctx.store, cardId)
    const scheduler = view.schedulerOf(card.deckId)
    const state = view.states.get(cardId) ?? null
    const offset = utcOffsetAt(view.now, view.defaults.timeZone)
    const days = (rating: ReviewRating) =>
      (scheduler.next(state, rating, view.now, offset).due - view.now) / DAY_MS
    return { again: days('again'), hard: days('hard'), good: days('good'), easy: days('easy') }
  },
})

export interface SessionSummary {
  id: string
  date: string
  /** When its first card was shown: its first answer, less the time that card took. */
  startedAt: number
  /** Its last answer. */
  endedAt: number
  /** Answers given (a card answered three times counts three), as "28 cards in 22 minutes". */
  answers: number
  /** Cards answered, each once. */
  cards: number
  durationMs: number
  lapses: number
}

function sessions(view: StudyView): Map<string, ReviewRow[]> {
  const bySession = new Map<string, ReviewRow[]>()
  for (const review of view.reviews.toSorted(byReplayOrder)) {
    const list = bySession.get(review.sessionId)
    if (list) list.push(review)
    else bySession.set(review.sessionId, [review])
  }
  return bySession
}

function summarize(view: StudyView, id: string, reviews: readonly ReviewRow[]): SessionSummary {
  // A review is timed at its answer: the session began as its first card was shown.
  const first = reviews[0]!
  const startedAt = first.at - first.durationMs
  return {
    id,
    date: view.dayOf(startedAt),
    startedAt,
    endedAt: reviews.at(-1)!.at,
    answers: reviews.length,
    cards: new Set(reviews.map((r) => r.cardId)).size,
    durationMs: reviews.reduce((sum, r) => sum + r.durationMs, 0),
    lapses: reviews.filter((r) => r.rating === 'again' && reviewKind(r) === 'review').length,
  }
}

/** Share of reviews of mature-state cards that weren't forgotten; null without such reviews. */
export function retentionOf(reviews: readonly ReviewRow[]): number | null {
  const graded = reviews.filter((r) => reviewKind(r) === 'review')
  return graded.length ? graded.filter((r) => r.rating !== 'again').length / graded.length : null
}

export function gradeCounts(reviews: readonly ReviewRow[]): Record<ReviewRating, number> {
  const counts = Object.fromEntries(ratings.map((r) => [r, 0])) as Record<ReviewRating, number>
  for (const review of reviews) counts[review.rating]++
  return counts
}

export const reviewSessionGet = defineQuery({
  id: 'review.session.get',
  title: 'Review session',
  schema: z.object({
    sessionId: z.union([z.literal('latest'), entityId]),
    /** Opaque; pass back `nextCursor`: the next of the session's cards. */
    cursor: z.string().regex(/^\d+$/).optional(),
  }),
  async run({ sessionId, cursor }, ctx) {
    // A named session needs its own reviews and cards; the latest needs every review.
    const view = await studyView(ctx, sessionId === 'latest' ? 'all' : { sessionId })
    const all = sessions(view)
    const id =
      sessionId === 'latest'
        ? [...all].toSorted((a, b) => b[1].at(-1)!.at - a[1].at(-1)!.at)[0]?.[0]
        : sessionId
    const reviews = id ? all.get(id) : undefined
    if (!id || !reviews) throw new CommandError('notFound', `No review session ${sessionId}`)
    const firstSeen = new Set(reviews.filter((r) => reviewKind(r) === 'new').map((r) => r.cardId))
    const learning = (cardId: string) => {
      const state = view.states.get(cardId)?.state
      return state === 'learning' || state === 'relearning'
    }
    return {
      ...summarize(view, id, reviews),
      grades: gradeCounts(reviews),
      retention: retentionOf(reviews),
      learned: reviews.filter((r) => reviewKind(r) === 'new' && r.rating !== 'again').length,
      /** Cards first studied in the session that are still learning. */
      stillLearning: [...firstSeen].filter(learning).length,
      slipped: await slippedTopics(ctx, view, reviews),
      againPer20: againPer20(reviews),
      events: reviews.map((r) => ({
        cardId: r.cardId,
        /** The card's state before it (new, learning, review, relearning), or cram. */
        kind: reviewKind(r),
        rating: r.rating,
        revealMs: r.revealMs,
        durationMs: r.durationMs,
        position: r.position,
        panelsOpened: r.panelsOpened,
      })),
      /** Where the AI's view of its cards starts (`cursor`). */
      cardsFrom: cursor ? Number(cursor) : 0,
    }
  },
  /**
   * The session's figures first, then its answers by card, last (each card once: its grades in
   * order and the seconds spent), not one row an answer. A long session's cards are the most
   * telling ones: most Again, then longest, `AI_SESSION_CARDS` a page from `cardsFrom`, with a
   * cursor to the next. Before, the cards came first and a long session's figures were cut off.
   */
  forAi({ events, againPer20: _rates, cardsFrom, ...session }) {
    const byCard = new Map<string, { cardId: string; grades: string[]; seconds: number }>()
    for (const event of events) {
      const card = byCard.get(event.cardId) ?? { cardId: event.cardId, grades: [], seconds: 0 }
      card.grades.push(event.rating)
      card.seconds += event.durationMs / 1000
      byCard.set(event.cardId, card)
    }
    const agains = (card: { grades: string[] }) => card.grades.filter((g) => g === 'again').length
    const telling = [...byCard.values()].toSorted(
      (a, b) => agains(b) - agains(a) || b.seconds - a.seconds,
    )
    return {
      ...session,
      // Counts, not the chart's rates: a short last block isn't scaled to 20.
      againByBlock: againBlocks(events),
      byCard: telling.slice(cardsFrom, cardsFrom + AI_SESSION_CARDS).map((card) => ({
        ...card,
        seconds: Math.round(card.seconds),
      })),
      ...(telling.length > cardsFrom + AI_SESSION_CARDS
        ? {
            moreCards: telling.length - cardsFrom - AI_SESSION_CARDS,
            nextCursor: String(cardsFrom + AI_SESSION_CARDS),
          }
        : {}),
    }
  },
})

/** The most cards of a session the AI reads, the most telling first (`review.session.get`). */
const AI_SESSION_CARDS = 50

/** How many cards a block of a session's chart of Again answers holds. */
export const AGAIN_BLOCK = 20

/**
 * A session's answers in blocks of 20, in order, each with its Again answers (cramming aside):
 * how it held up as it went on. The last block holds what's left.
 */
export function againBlocks(
  answers: readonly { rating: ReviewRating; kind: string }[],
): { answers: number; again: number }[] {
  const blocks: { answers: number; again: number }[] = []
  for (let start = 0; start < answers.length; start += AGAIN_BLOCK) {
    const block = answers.slice(start, start + AGAIN_BLOCK)
    const again = block.filter((a) => a.rating === 'again' && a.kind !== 'cram').length
    blocks.push({ answers: block.length, again })
  }
  return blocks
}

/**
 * The chart's Again per 20 cards, block by block (`againBlocks`). The last block, when it holds
 * fewer, counts at its rate (rounded to a tenth), or not at all under half a block, so a short end
 * doesn't look like a recovery.
 */
function againPer20(reviews: readonly ReviewRow[]): number[] {
  return againBlocks(reviews.map((r) => ({ rating: r.rating, kind: reviewKind(r) })))
    .filter((block, i) => i === 0 || block.answers >= AGAIN_BLOCK / 2)
    .map((block) => Math.round(((block.again * AGAIN_BLOCK) / block.answers) * 10) / 10)
}

/**
 * The topics a session's cards were forgotten in most, most first, at most five: a lapse (Again
 * on a review card, as the session's own count has it; not a new or learning card's) counts in
 * each topic its card is tagged with.
 */
async function slippedTopics(ctx: QueryContext, view: StudyView, reviews: readonly ReviewRow[]) {
  const cards = new Map(view.cards.map((card) => [card.id, card]))
  const lapses = new Map<string, number>()
  for (const review of reviews) {
    if (review.rating !== 'again' || reviewKind(review) !== 'review') continue
    const card = cards.get(review.cardId)
    for (const tag of card?.tags ?? []) lapses.set(tag, (lapses.get(tag) ?? 0) + 1)
  }
  const slipped: { topicId: string; path: string; lapses: number }[] = []
  for (const [path, count] of lapses) {
    const [topic] = (await ctx.store.where('topics', 'path', path)).filter((t) => !t.deleted)
    if (topic) slipped.push({ topicId: topic.id, path, lapses: count })
  }
  return slipped.toSorted((a, b) => b.lapses - a.lapses || a.path.localeCompare(b.path)).slice(0, 5)
}

export const reviewSessionList = defineQuery({
  id: 'review.session.list',
  title: 'Recent sessions',
  schema: z.object({ limit: z.number().int().min(1).max(200).optional() }),
  async run({ limit = 20 }, ctx) {
    const view = await studyView(ctx)
    return [...sessions(view)]
      .map(([id, reviews]) => summarize(view, id, reviews))
      .toSorted((a, b) => b.startedAt - a.startedAt)
      .slice(0, limit)
  },
})

const weekStartDay = { sunday: 0, monday: 1, saturday: 6 } as const

/**
 * Study days with at least one review, from the review buckets. A bucket counts on the day it
 * starts in: a day start that isn't on a quarter hour can shift a few minutes of reviews.
 */
export async function studiedDays(ctx: QueryContext, view: StudyView): Promise<Set<string>> {
  const buckets = await ctx.store.range('reviewBuckets', 'start', {})
  return new Set(buckets.map((bucket) => view.dayOf(bucket.start)))
}

export function currentStreak(view: StudyView, days: ReadonlySet<string>): number {
  let day = days.has(view.today) ? view.today : addDays(view.today, -1)
  let streak = 0
  while (days.has(day)) {
    streak++
    day = addDays(day, -1)
  }
  return streak
}

export const reviewStreakGet = defineQuery({
  id: 'review.streak.get',
  title: 'Streak',
  async run(_params, ctx) {
    const view = await studyView(ctx, {})
    const days = await studiedDays(ctx, view)
    let best = 0
    for (const day of days) {
      if (days.has(addDays(day, -1))) continue
      let run = 0
      while (days.has(addDays(day, run))) run++
      best = Math.max(best, run)
    }
    const start = weekStartDay[await ctx.settings.get('general.weekStart')]
    const weekBegins = addDays(view.today, -((weekday(view.today) - start + 7) % 7))
    return {
      current: currentStreak(view, days),
      best,
      week: Array.from({ length: 7 }, (_, i) => days.has(addDays(weekBegins, i))),
    }
  },
})

export const cardHistoryGet = defineQuery({
  id: 'card.history.get',
  title: 'Card review history',
  schema: z.object({ cardId: entityId }),
  async run({ cardId }, ctx) {
    const reviews = await ctx.store.where('reviews', 'cardId', cardId)
    return reviews
      .toSorted(byReplayOrder)
      .map(({ hlc: _hlc, index: _index, cardId: _cardId, ...review }) => review)
  },
})

/** The session in progress on this device: the card to show, whether its answer shows, progress. */
export const reviewCurrentGet = defineQuery({
  id: 'review.current.get',
  title: 'Current review',
  ai: 'never',
  async run(_params, ctx) {
    const session = await activeSession(ctx.store)
    if (!session) return null
    // Shown for every card: today's and the session's reviews are all it needs.
    const view = await loadSessionView(ctx.store, ctx.settings, ctx.now, ctx.timeZone, session)
    const progress = progressOf(view, session)
    return {
      sessionId: session.id,
      scope: session.scope,
      ...(session.custom ? { custom: session.custom } : {}),
      cardId: progress.current,
      revealed:
        progress.current !== null &&
        session.revealed?.cardId === progress.current &&
        session.revealed.position === progress.done + 1,
      done: progress.done,
      total: progress.total,
      /** The next cards, to read ahead (their faces and media). */
      upcoming: progress.upcoming,
      // Done for now: when the next learning card is due later today.
      ...(progress.nextDueAt === null ? {} : { nextDueAt: progress.nextDueAt }),
    }
  },
})

/**
 * How many cards a change would recalculate the schedules of, and in how many decks: the cards
 * of the decks whose scheduler it makes different (`reschedules` on the command). Read before
 * the change runs, so an interface can say what a long one costs; none for a command that never
 * recalculates.
 */
export const reviewRescheduleCount = defineQuery({
  id: 'review.reschedule.count',
  title: 'Cards a change recalculates',
  ai: 'never',
  schema: z.object({ commandId: z.string(), params: z.unknown() }),
  async run({ commandId, params }, ctx) {
    const def = ctx.commands.find((command) => command.id === commandId)
    if (!def) throw new CommandError('unknownCommand', `No command ${commandId}`)
    if (!def.reschedules) return { cards: 0, decks: 0 }
    const change = await def.reschedules(validateParams(def, params), ctx.store)
    const deckIds = decksRescheduled(await readSchedulingInputs(ctx.store), change)
    let cards = 0
    let decks = 0
    for (const count of await ctx.store.getMany('deckCounts', deckIds)) {
      if (!count?.cards) continue
      cards += count.cards
      decks += 1
    }
    return { cards, decks }
  },
})

/**
 * A review session's own record on this device (its scope, when it started and ended, its custom
 * study): the one asked for, or the active one (not ended, the latest started); null when none.
 */
export const reviewSessionStateGet = defineQuery({
  id: 'review.session.state.get',
  title: 'Review session on this device',
  schema: z.object({ sessionId: entityId.optional() }),
  ai: 'never',
  async run({ sessionId }, ctx) {
    if (sessionId) return (await ctx.store.get('sessions', sessionId)) ?? null
    return (await activeSession(ctx.store)) ?? null
  },
})

/**
 * A card's history as its editor lists it: reviews and schedule changes (forget, due date), in
 * the order they replay in.
 */
export const cardTimelineGet = defineQuery({
  id: 'card.timeline.get',
  title: 'Card history',
  schema: z.object({ cardId: entityId }),
  ai: 'never',
  async run({ cardId }, ctx) {
    const reviews = (await ctx.store.where('reviews', 'cardId', cardId)).map((review) => ({
      kind: 'review' as const,
      at: review.at,
      hlc: review.hlc,
      index: review.index,
      id: review.id,
      rating: review.rating,
      scheduled: review.scheduled,
      imported: review.importId !== undefined,
    }))
    const changes = (await ctx.store.where('scheduleChanges', 'cardId', cardId)).map((change) => ({
      kind: change.kind,
      at: change.at,
      hlc: change.hlc,
      index: change.index,
      id: change.id,
    }))
    return [...reviews, ...changes]
      .toSorted(byReplayOrder)
      .map(({ hlc: _hlc, index: _index, id: _id, ...entry }) => entry)
  },
})
