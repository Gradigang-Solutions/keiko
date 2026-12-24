import {
  DAY_MS,
  PREVIEW_DELAYS,
  addDays,
  answerIs,
  buildDailyQueue,
  byReplayOrder,
  decksRescheduled,
  ratings,
  readSchedulingInputs,
  scheduleAvailability,
  retentionOf,
  studyDay,
  studyDayStart,
  utcOffsetAt,
  weekday,
  type AnswerTerm,
  type ReadTables,
  type ReviewRating,
  type ReviewRow,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { deckSubtree, entityId, noCard, requireTopic, topicsIndex } from '../content/lookup.ts'
import {
  defineQuery,
  type CommandInfo,
  type QueryContext,
  type RescheduleReach,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { asksPage, asPage, compareIds, pageOf, pageParams } from '../paging.ts'
import { weekStartDay } from '../settings/catalog.ts'
import { validateParams } from '../validate.ts'
import {
  activeSession,
  cardsInScope,
  loadSessionView,
  loadStudyView,
  progressOf,
  sessionInProgress,
  type StudyWindow,
} from './load.ts'

export function studyView(ctx: QueryContext, window: StudyWindow = 'all'): Promise<StudyView> {
  return loadStudyView(ctx.store, ctx.settings, ctx.now, ctx.timeZone, window)
}

const deckScope = z.object({ deckId: entityId.optional() }).optional()
const forecastScope = z
  .object({ deckId: entityId.optional(), topicId: entityId.optional() })
  .optional()
const scopeOf = (scope: { deckId?: string | undefined } | undefined) =>
  scope?.deckId ? ({ kind: 'deck', deckId: scope.deckId } as const) : ({ kind: 'all' } as const)

const DEFAULT_SECONDS_PER_CARD = 10

/** What a day's limits let a session of each deck hold (`undefined`: every deck), in order. */
export async function todayQueues(
  ctx: QueryContext,
  deckIds: readonly (string | undefined)[],
  at = ctx.now,
) {
  const buckets = await ctx.store.range('reviewBuckets', 'start', { from: ctx.now - 30 * DAY_MS })
  const reviewed = buckets.reduce((sum, b) => sum + b.reviews, 0)
  const seconds = reviewed
    ? buckets.reduce((sum, b) => sum + b.durationMs, 0) / reviewed / 1000
    : DEFAULT_SECONDS_PER_CARD
  return Promise.all(
    deckIds.map(async (deckId) => {
      // From the due and new-card indexes, never every card.
      const scope = scopeOf({ deckId })
      const view = await studyView({ ...ctx, now: at }, { today: true, scope })
      const order = deckId ? view.settingsOf(deckId).order : 'reviewsFirst'
      const { counts } = buildDailyQueue(view, cardsInScope(view, scope), order)
      const total = counts.review + counts.learning + counts.new
      return { ...counts, total, estimatedMinutes: Math.ceil((total * seconds) / 60) }
    }),
  )
}
export type TodayQueue = Awaited<ReturnType<typeof todayQueues>>[number]

const reviewQueueGet = defineQuery({
  id: 'review.queue.get',
  title: 'Due today',
  schema: z
    .object({
      scope: deckScope,
      day: z.iso
        .date()
        .optional()
        .describe(
          'A study day, today or later: it starts at general.dayStart in the device’s time zone. A later day is counted as it starts, with nothing reviewed before. Today when left out.',
        ),
    })
    .describe("What today's limits let a session hold."),
  async run({ scope, day }, ctx) {
    const [queue] = await todayQueues(ctx, [scope?.deckId], await readingTime(ctx, day))
    return queue!
  },
})

async function readingTime(ctx: QueryContext, day: string | undefined): Promise<number> {
  if (day === undefined) return ctx.now
  const dayStart = await ctx.settings.get('general.dayStart')
  const today = studyDay(ctx.now, ctx.timeZone, dayStart)
  if (day < today) throw new CommandError('invalidParams', `${day} is over: today is ${today}`)
  return day === today ? ctx.now : studyDayStart(day, ctx.timeZone, dayStart)
}

export const reviewForecastGet = defineQuery({
  id: 'review.forecast.get',
  title: 'Upcoming reviews',
  schema: z.object({ days: z.number().int().min(1).max(365), scope: forecastScope }),
  async run({ days, scope }, ctx) {
    // Never every card: only schedules due before the window ends.
    const view = await studyView(ctx, {})
    let deckIds: Set<string> | null = null
    if (scope?.deckId) {
      if (!view.decks.has(scope.deckId))
        throw new CommandError('notFound', `No deck ${scope.deckId}`)
      deckIds = new Set(deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id))
    }
    let topicPath: string | null = null
    if (scope?.topicId) {
      topicPath = (await requireTopic(ctx.store, scope.topicId)).path
    }
    const end = studyDayStart(
      addDays(view.today, days),
      view.defaults.timeZone,
      view.defaults.dayStart,
    )
    const counts = new Map<string, number>()
    for (const row of await ctx.store.range('schedules', 'due', { to: end })) {
      if (deckIds && !deckIds.has(row.deckId)) continue
      // A card's row lists each topic path its tags reach: a topic's cards and its subtopics'.
      if (topicPath !== null && !row.topics.includes(topicPath)) continue
      // A cram hold and a burial count, so a buried card counts the day its burial ends.
      const { availableAt } = scheduleAvailability(row, view)
      if (availableAt === null || availableAt >= end) continue
      const day = availableAt <= view.now ? view.today : view.dayOf(availableAt)
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
    const rows = Array.from({ length: days }, (_, i) => {
      const date = addDays(view.today, i)
      return { date, count: counts.get(date) ?? 0 }
    })
    // Today's backlog left out.
    const ahead = rows.slice(1).reduce((sum, day) => sum + day.count, 0)
    return {
      days: rows,
      ahead: { total: ahead, perDay: days > 1 ? Math.round(ahead / (days - 1)) : 0 },
    }
  },
})

const reviewIntervalsGet = defineQuery({
  id: 'review.intervals.get',
  title: 'Next intervals for a card',
  ai: 'never',
  schema: z.object({
    cardId: entityId,
    /** In a preview, Again and Hard bring it back soon; Good and Easy end it (`ends`). */
    sessionId: entityId.optional(),
  }),
  async run(
    { cardId, sessionId },
    ctx,
  ): Promise<{
    again: number
    hard: number
    good: number
    easy: number
    ends?: ReviewRating[]
  }> {
    const session = sessionId ? await ctx.store.get('sessions', sessionId) : undefined
    const preview = session?.custom?.reschedule === false
    const view = await studyView(ctx, { cardIds: [cardId] })
    const card = view.cards.find((c) => c.id === cardId)
    if (!card) throw await noCard(ctx.store, cardId)
    const scheduler = view.schedulerOf(card.deckId)
    const state = view.states.get(cardId) ?? null
    const offset = utcOffsetAt(view.now, view.defaults.timeZone)
    const days = (rating: ReviewRating) =>
      (scheduler.next(state, rating, view.now, offset).due - view.now) / DAY_MS
    if (preview) {
      return {
        again: PREVIEW_DELAYS.again / DAY_MS,
        hard: PREVIEW_DELAYS.hard / DAY_MS,
        good: days('good'),
        easy: days('easy'),
        ends: ['good', 'easy'],
      }
    }
    return { again: days('again'), hard: days('hard'), good: days('good'), easy: days('easy') }
  },
})

export interface SessionSummary {
  id: string
  date: string
  /** Its first answer less the time that card took: a review is timed at its answer. */
  startedAt: number
  endedAt: number
  answers: number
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
    lapses: reviews.filter((r) => countsAs(view, 'lapse', r)).length,
  }
}

const countsAs = (view: StudyView, term: AnswerTerm, review: ReviewRow) =>
  answerIs(term, view.kindOf(review), review.rating)

function gradeCounts(reviews: readonly ReviewRow[]): Record<ReviewRating, number> {
  const counts = Object.fromEntries(ratings.map((r) => [r, 0])) as Record<ReviewRating, number>
  for (const review of reviews) counts[review.rating]++
  return counts
}

export const reviewSessionGet = defineQuery({
  id: 'review.session.get',
  title: 'Review session',
  schema: z
    .object({
      sessionId: z.union([z.literal('latest'), entityId]),
      cursor: z.string().regex(/^\d+$/).optional(),
    })
    .describe('lapses counts Again on cards in review.'),
  async run({ sessionId, cursor }, ctx) {
    const view = await studyView(ctx, sessionId === 'latest' ? 'all' : { sessionId })
    const all = sessions(view)
    const id =
      sessionId === 'latest'
        ? [...all].toSorted((a, b) => b[1].at(-1)!.at - a[1].at(-1)!.at)[0]?.[0]
        : sessionId
    const reviews = id ? all.get(id) : undefined
    if (!id || !reviews) throw new CommandError('notFound', `No review session ${sessionId}`)
    const firstSeen = new Set(
      reviews.filter((r) => countsAs(view, 'learned', r)).map((r) => r.cardId),
    )
    const graded = reviews.filter((r) => countsAs(view, 'graded', r)).length
    const learning = (cardId: string) => {
      const state = view.states.get(cardId)?.state
      return state === 'learning' || state === 'relearning'
    }
    return {
      ...summarize(view, id, reviews),
      grades: gradeCounts(reviews),
      retention: retentionOf(graded, reviews.filter((r) => countsAs(view, 'lapse', r)).length),
      graded,
      learned: reviews.filter((r) => countsAs(view, 'learned', r)).length,
      stillLearning: [...firstSeen].filter(learning).length,
      slipped: await slippedTopics(ctx, view, reviews),
      againPer20: againPer20(view, reviews),
      events: reviews.map((r) => ({
        cardId: r.cardId,
        kind: view.kindOf(r),
        rating: r.rating,
        revealMs: r.revealMs,
        durationMs: r.durationMs,
        position: r.position,
        panelsOpened: r.panelsOpened,
      })),
      cardsFrom: cursor ? Number(cursor) : 0,
    }
  },
  // Figures first, so a long session's aren't cut off; then the most telling cards, by page.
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

const AI_SESSION_CARDS = 50

export const AGAIN_BLOCK = 20

export function againBlocks(
  answers: readonly { rating: ReviewRating; kind: string }[],
): { answers: number; again: number }[] {
  const blocks: { answers: number; again: number }[] = []
  for (let start = 0; start < answers.length; start += AGAIN_BLOCK) {
    const block = answers.slice(start, start + AGAIN_BLOCK)
    const again = block.filter((a) => answerIs('again', a.kind, a.rating)).length
    blocks.push({ answers: block.length, again })
  }
  return blocks
}

// A short last block counts at its rate, or not at all under half a block, so a short end
// doesn't look like a recovery.
function againPer20(view: StudyView, reviews: readonly ReviewRow[]): number[] {
  return againBlocks(reviews.map((r) => ({ rating: r.rating, kind: view.kindOf(r) })))
    .filter((block, i) => i === 0 || block.answers >= AGAIN_BLOCK / 2)
    .map((block) => Math.round(((block.again * AGAIN_BLOCK) / block.answers) * 10) / 10)
}

async function slippedTopics(ctx: QueryContext, view: StudyView, reviews: readonly ReviewRow[]) {
  const cards = new Map(view.cards.map((card) => [card.id, card]))
  const lapses = new Map<string, number>()
  for (const review of reviews) {
    if (!countsAs(view, 'lapse', review)) continue
    const card = cards.get(review.cardId)
    for (const tag of card?.tags ?? []) lapses.set(tag, (lapses.get(tag) ?? 0) + 1)
  }
  const slipped: { topicId: string; path: string; lapses: number }[] = []
  const { byPath } = await topicsIndex(ctx.store)
  for (const [path, count] of lapses) {
    const topic = byPath.get(path)
    if (topic) slipped.push({ topicId: topic.id, path, lapses: count })
  }
  return slipped.toSorted((a, b) => b.lapses - a.lapses || a.path.localeCompare(b.path)).slice(0, 5)
}

const RECENT_SESSIONS = 20

const reviewSessionList = defineQuery({
  id: 'review.session.list',
  title: 'Recent sessions',
  schema: z
    .object(pageParams('sessions, the newest first'))
    .describe(
      `Without limit or cursor, the ${RECENT_SESSIONS} most recent. lapses counts Again on cards in review.`,
    ),
  async run(params, ctx) {
    const view = await studyView(ctx)
    const rows = [...sessions(view)].map(([id, reviews]) => summarize(view, id, reviews))
    const sorted = rows.toSorted((a, b) => b.startedAt - a.startedAt || compareIds(a.id, b.id))
    if (!asksPage(params)) return sorted.slice(0, RECENT_SESSIONS)
    const { rows: page, paging } = pageOf(sorted, params)
    return asPage('sessions', page, paging)
  },
})

// A bucket counts on the day it starts in: a day start off the quarter hour can shift a few
// minutes of reviews.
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

const reviewStreakGet = defineQuery({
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

const cardHistoryGet = defineQuery({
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

const reviewCurrentGet = defineQuery({
  id: 'review.current.get',
  title: 'Current review',
  ai: 'never',
  async run(_params, ctx) {
    const session = await activeSession(ctx.store)
    if (!session) return null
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
      upcoming: progress.upcoming,
      ...(progress.nextDueAt === null ? {} : { nextDueAt: progress.nextDueAt }),
    }
  },
})

// Below this many cards, a recalculating change runs at once without asking.
export const RECALCULATE_ASK = 500

const reviewRescheduleCount = defineQuery({
  id: 'review.reschedule.count',
  title: 'Cards a change recalculates',
  ai: 'never',
  schema: z.object({ commandId: z.string(), params: z.unknown() }),
  async run({ commandId, params }, ctx) {
    const def = ctx.commands.find((command) => command.id === commandId)
    if (!def) throw new CommandError('unknownCommand', `No command ${commandId}`)
    const commands = new Map(ctx.commands.map((command) => [command.id, command]))
    return (
      (await rescheduleReach(def, validateParams(def, params), ctx.store, commands)) ?? NO_REACH
    )
  },
})

const NO_REACH: RescheduleReach = { cards: 0, decks: 0 }

export async function rescheduleReach(
  def: CommandInfo,
  params: unknown,
  read: ReadTables,
  commands: ReadonlyMap<string, CommandInfo>,
): Promise<RescheduleReach | null> {
  if (!def.reschedules) return null
  const change = await def.reschedules(params, read, commands)
  const deckIds = decksRescheduled(await readSchedulingInputs(read), change)
  // A deleted card's schedule is rebuilt too, as its history still counts.
  let cards = 0
  let decks = 0
  for (const deckCards of await read.whereMany('cards', 'deckId', deckIds)) {
    if (deckCards.length === 0) continue
    cards += deckCards.length
    decks += 1
  }
  return { cards, decks }
}

// `inProgress`: not ended and started this study day; it holds sync back and Home offers to
// resume it.
const reviewSessionStateGet = defineQuery({
  id: 'review.session.state.get',
  title: 'Review session on this device',
  schema: z.object({ sessionId: entityId.optional() }),
  ai: 'never',
  async run({ sessionId }, ctx) {
    const session = sessionId
      ? await ctx.store.get('sessions', sessionId)
      : await activeSession(ctx.store)
    if (!session) return null
    return {
      ...session,
      inProgress: await sessionInProgress(session, ctx.settings, ctx.now, ctx.timeZone),
    }
  },
})

// Interfaces count and label days from this, never from the calendar.
const reviewTodayGet = defineQuery({
  id: 'review.today.get',
  title: 'Today’s study day',
  ai: 'never',
  async run(_params, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const day = studyDay(ctx.now, ctx.timeZone, dayStart)
    const weekStart = weekStartDay[await ctx.settings.get('general.weekStart')]
    return {
      day,
      start: studyDayStart(day, ctx.timeZone, dayStart),
      end: studyDayStart(addDays(day, 1), ctx.timeZone, dayStart),
      weekday: weekday(day),
      weekStart,
      inWeek: (weekday(day) - weekStart + 7) % 7,
    }
  },
})

const cardTimelineGet = defineQuery({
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

export const queries = [
  reviewQueueGet,
  reviewForecastGet,
  reviewIntervalsGet,
  reviewSessionGet,
  reviewSessionList,
  reviewStreakGet,
  cardHistoryGet,
  reviewCurrentGet,
  reviewRescheduleCount,
  reviewSessionStateGet,
  reviewTodayGet,
  cardTimelineGet,
] as const
