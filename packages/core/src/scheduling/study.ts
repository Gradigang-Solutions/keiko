import type { DeckSettings } from '../events/content.ts'
import type { CardRow, DeckRow, ReviewRow } from '../projections/tables.ts'
import { nextStudyDayStart, studyDay } from '../domain/time.ts'
import { createScheduler, replayReviews } from './index.ts'
import type { Scheduler, SchedulerParams, SchedulingState } from './types.ts'

/** Learning cards due within this window are shown rather than making the learner wait. */
export const LEARN_AHEAD_MS = 20 * 60 * 1000

export type StudyOrder = NonNullable<DeckSettings['order']>

export interface EffectiveDeckSettings {
  newPerDay: number
  maxReviewsPerDay: number
  scheduler: 'fsrs' | 'sm2'
  desiredRetention: number
  order: StudyOrder
  learningSteps: readonly string[]
  relearningSteps: readonly string[]
  maxInterval: number
  /** Null: the scheduler's defaults. */
  fsrsWeights: readonly number[] | null
}

/** Global values decks inherit when nothing overrides them. */
export interface StudyDefaults {
  scheduler: 'fsrs' | 'sm2'
  desiredRetention: number
  learningSteps: readonly string[]
  maxInterval: number
  buryRelated: boolean
  dayStart: string
  timeZone: string
}

export const DEFAULT_NEW_PER_DAY = 20
export const DEFAULT_MAX_REVIEWS_PER_DAY = 200
export const DEFAULT_ORDER: StudyOrder = 'reviewsFirst'

/** Resolves a deck's `null` overrides from its parent (when inheriting), then the defaults. */
export function effectiveDeckSettings(
  decks: ReadonlyMap<string, DeckRow>,
  deckId: string,
  defaults: StudyDefaults,
): EffectiveDeckSettings {
  const deck = decks.get(deckId)
  const parent =
    deck?.settings.inheritFromParent && deck.parentId && decks.has(deck.parentId)
      ? effectiveDeckSettings(decks, deck.parentId, defaults)
      : null
  const s = deck?.settings
  const learningSteps = s?.learningSteps ?? parent?.learningSteps ?? defaults.learningSteps
  return {
    newPerDay: s?.newPerDay ?? parent?.newPerDay ?? DEFAULT_NEW_PER_DAY,
    maxReviewsPerDay:
      s?.maxReviewsPerDay ?? parent?.maxReviewsPerDay ?? DEFAULT_MAX_REVIEWS_PER_DAY,
    scheduler: s?.scheduler ?? parent?.scheduler ?? defaults.scheduler,
    desiredRetention: s?.desiredRetention ?? parent?.desiredRetention ?? defaults.desiredRetention,
    order: s?.order ?? parent?.order ?? DEFAULT_ORDER,
    learningSteps,
    // Relearning defaults to the last learning step of the steps this deck ends up with.
    relearningSteps: s?.relearningSteps ?? parent?.relearningSteps ?? learningSteps.slice(-1),
    maxInterval: s?.maxInterval ?? parent?.maxInterval ?? defaults.maxInterval,
    fsrsWeights: s?.fsrsWeights ?? parent?.fsrsWeights ?? null,
  }
}

/**
 * Everything study queries and commands need, computed once per read: each card's scheduling
 * state (replayed from its reviews with its deck's scheduler) and the day's boundaries.
 */
export interface StudyView {
  now: number
  today: string
  /** When the next study day starts. */
  dayEnd: number
  defaults: StudyDefaults
  decks: ReadonlyMap<string, DeckRow>
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  reviewsByCard: ReadonlyMap<string, readonly ReviewRow[]>
  states: ReadonlyMap<string, SchedulingState | null>
  settingsOf(deckId: string): EffectiveDeckSettings
  schedulerOf(deckId: string): Scheduler
  /** A card's schedule from its reviews, deleted cards included (`states` holds live cards). */
  stateFor(card: CardRow): SchedulingState | null
  dayOf(ms: number): string
}

export function createStudyView(input: {
  now: number
  defaults: StudyDefaults
  decks: readonly DeckRow[]
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  /** The store's schedule cache; without one, every schedule is computed. */
  cache?: ScheduleCache
}): StudyView {
  const { now, defaults } = input
  const decks = new Map(input.decks.map((deck) => [deck.id, deck]))
  const settingsCache = new Map<string, EffectiveDeckSettings>()
  const schedulerCache = new Map<string, Scheduler>()
  const schedulerKeys = new Map<Scheduler, string>()
  const settingsOf = (deckId: string) => {
    let settings = settingsCache.get(deckId)
    if (!settings)
      settingsCache.set(deckId, (settings = effectiveDeckSettings(decks, deckId, defaults)))
    return settings
  }
  const schedulerOf = (deckId: string) => {
    const settings = settingsOf(deckId)
    const params: SchedulerParams = {
      kind: settings.scheduler,
      desiredRetention: settings.desiredRetention,
      maxInterval: settings.maxInterval,
      learningSteps: settings.learningSteps,
      relearningSteps: settings.relearningSteps,
      weights: settings.fsrsWeights,
    }
    const key = JSON.stringify(params)
    let scheduler = schedulerCache.get(key)
    if (!scheduler) {
      schedulerCache.set(key, (scheduler = createScheduler(params)))
      schedulerKeys.set(scheduler, key)
    }
    return scheduler
  }
  const reviewsByCard = new Map<string, ReviewRow[]>()
  for (const review of input.reviews) {
    const list = reviewsByCard.get(review.cardId)
    if (list) list.push(review)
    else reviewsByCard.set(review.cardId, [review])
  }
  const stateFor = (card: CardRow) => {
    const scheduler = schedulerOf(card.deckId)
    const reviews = reviewsSinceCreation(card, reviewsByCard)
    const compute = () => replayReviews(scheduler, reviews)
    if (!input.cache) return compute()
    // Everything a replay reads from each review: a redo keeps the review id with a new time.
    const inputs = reviews.map(
      (review) => `${review.id}@${review.hlc}/${review.at}/${review.rating}`,
    )
    const key = `${schedulerKeys.get(scheduler)!}|${inputs.join(',')}`
    return input.cache.schedule(card.id, key, compute)
  }
  const states = new Map<string, SchedulingState | null>()
  for (const card of input.cards) states.set(card.id, stateFor(card))
  const dayOf = (ms: number) => studyDay(ms, defaults.timeZone, defaults.dayStart)
  return {
    now,
    today: dayOf(now),
    dayEnd: nextStudyDayStart(now, defaults.timeZone, defaults.dayStart),
    defaults,
    decks,
    cards: input.cards,
    reviews: input.reviews,
    reviewsByCard,
    states,
    settingsOf,
    schedulerOf,
    stateFor,
    dayOf,
  }
}

/**
 * The reviews a card's schedule counts: those after it was created. A card made again (a reverse
 * side removed and added back, a note recreated) starts new; a restored card (undo of a delete)
 * keeps its creation, so its history counts again. HLC timestamps order this across devices.
 */
export function reviewsSinceCreation(
  card: CardRow,
  reviewsByCard: ReadonlyMap<string, readonly ReviewRow[]>,
): readonly ReviewRow[] {
  return (reviewsByCard.get(card.id) ?? []).filter((review) => review.hlc > card.createdHlc)
}

/**
 * Memoized schedules: a card's schedule is a pure function of its scheduler settings and its
 * reviews, so it's reused while both are unchanged (same reviews with the same times and ratings, in order). One entry per
 * card, replaced when its inputs change. Each store gets its own cache (a device shares one
 * between its bus and its rebase buses).
 */
export interface ScheduleCache {
  schedule(
    cardId: string,
    key: string,
    compute: () => SchedulingState | null,
  ): SchedulingState | null
}

/**
 * `limit` drops the least recently used cards past that many. Unlimited by default: on a device
 * the cache costs about as much as the card rows a study view loads anyway. A server sets a limit
 * per user. Study views walk every card in the same order, so a collection bigger than the limit
 * gets no reuse at all: set it above the largest collection, not as a target size.
 */
export function createScheduleCache(limit = Infinity): ScheduleCache {
  const entries = new Map<string, { key: string; state: SchedulingState | null }>()
  return {
    schedule(cardId, key, compute) {
      const cached = entries.get(cardId)
      entries.delete(cardId)
      const entry = cached?.key === key ? cached : { key, state: compute() }
      // Re-inserting keeps the Map ordered from least to most recently used.
      entries.set(cardId, entry)
      if (entries.size > limit) entries.delete(entries.keys().next().value!)
      return entry.state
    },
  }
}

export type QueueKind = 'new' | 'learning' | 'review'

/** What a card is today: null when it isn't due (or is suspended / buried). */
export function dueKind(view: StudyView, card: CardRow): QueueKind | null {
  if (card.suspended || (card.buriedUntil !== null && card.buriedUntil > view.now)) return null
  const state = view.states.get(card.id) ?? null
  if (!state || state.state === 'new') return 'new'
  if (state.due >= view.dayEnd) return null
  return state.state === 'review' ? 'review' : 'learning'
}

export interface DailyQueue {
  /** Review and new cards, in study order. Learning cards are picked by `nextCard`. */
  queue: string[]
  counts: { review: number; learning: number; new: number }
}

/** Interleaves `inserted` evenly among `base`. */
function interleave<T>(base: readonly T[], inserted: readonly T[]): T[] {
  if (base.length === 0 || inserted.length === 0) return [...base, ...inserted]
  const result: T[] = []
  const every = (base.length + inserted.length) / inserted.length
  let b = 0
  let i = 0
  for (let n = 0; n < base.length + inserted.length; n++) {
    if (i < inserted.length && n >= Math.round(i * every + every / 2) - 1)
      result.push(inserted[i++]!)
    else result.push(base[b++]!)
  }
  return result
}

/**
 * Today's queue for a set of cards: due reviews and new cards within each deck's daily limits
 * (minus what was already studied today), at most one card per note when burying related cards.
 */
export function buildDailyQueue(
  view: StudyView,
  cards: readonly CardRow[],
  order: StudyOrder,
): DailyQueue {
  const todays = view.reviews.filter((review) => view.dayOf(review.at) === view.today)
  const studiedToday = { new: new Map<string, number>(), review: new Map<string, number>() }
  const notesToday = new Set<string>()
  const cardById = new Map(view.cards.map((card) => [card.id, card]))
  for (const review of todays) {
    const card = cardById.get(review.cardId)
    if (!card) continue
    notesToday.add(card.noteId)
    const bucket =
      review.previousState === 'new'
        ? studiedToday.new
        : review.previousState === 'review'
          ? studiedToday.review
          : null
    bucket?.set(card.deckId, (bucket.get(card.deckId) ?? 0) + 1)
  }

  const reviews: CardRow[] = []
  const fresh: CardRow[] = []
  let learning = 0
  for (const card of cards) {
    const kind = dueKind(view, card)
    if (kind === 'learning') learning++
    else if (kind === 'review') reviews.push(card)
    else if (kind === 'new') fresh.push(card)
  }
  const due = (card: CardRow) => view.states.get(card.id)?.due ?? 0
  const byDue = reviews.toSorted((a, b) => due(a) - due(b) || (a.id < b.id ? -1 : 1))
  const byCreation = fresh.toSorted(
    (a, b) => a.createdAt - b.createdAt || (a.noteId < b.noteId ? -1 : 1) || a.ord - b.ord,
  )

  const usedNotes = new Set(view.defaults.buryRelated ? notesToday : [])
  const taken = { new: new Map<string, number>(), review: new Map<string, number>() }
  const pick = (list: CardRow[], kind: 'new' | 'review') =>
    list.filter((card) => {
      const limit =
        kind === 'new'
          ? view.settingsOf(card.deckId).newPerDay
          : view.settingsOf(card.deckId).maxReviewsPerDay
      const used = (studiedToday[kind].get(card.deckId) ?? 0) + (taken[kind].get(card.deckId) ?? 0)
      if (used >= limit) return false
      if (view.defaults.buryRelated) {
        if (usedNotes.has(card.noteId)) return false
        usedNotes.add(card.noteId)
      }
      taken[kind].set(card.deckId, (taken[kind].get(card.deckId) ?? 0) + 1)
      return true
    })
  const pickedReviews = pick(byDue, 'review')
  const pickedNew = pick(byCreation, 'new')
  const queue =
    order === 'newFirst'
      ? [...pickedNew, ...pickedReviews]
      : order === 'mixed'
        ? interleave(pickedReviews, pickedNew)
        : [...pickedReviews, ...pickedNew]
  return {
    queue: queue.map((card) => card.id),
    counts: { review: pickedReviews.length, learning, new: pickedNew.length },
  }
}

export interface SessionProgress {
  /** Card to show now, or null when the session is complete. */
  current: string | null
  done: number
  /** Done plus what's left; grows when learning cards come back. */
  total: number
}

/**
 * Picks the next card of a session: a learning card that is due, else the next unseen queue card,
 * else a learning card due within the learn-ahead window.
 */
export function sessionProgress(
  view: StudyView,
  session: { id: string; queue: readonly string[] },
  inScope: readonly CardRow[],
): SessionProgress {
  const sessionReviews = view.reviews.filter((review) => review.sessionId === session.id)
  const seen = new Set(sessionReviews.map((review) => review.cardId))
  const live = new Map(inScope.map((card) => [card.id, card]))
  const learning = inScope
    .filter((card) => dueKind(view, card) === 'learning')
    .map((card) => ({ id: card.id, due: view.states.get(card.id)!.due }))
    .filter((card) => card.due <= view.now + LEARN_AHEAD_MS)
    .toSorted((a, b) => a.due - b.due || (a.id < b.id ? -1 : 1))
  const remainingQueue = session.queue.filter((id) => {
    const card = live.get(id)
    return card !== undefined && !seen.has(id) && dueKind(view, card) !== null
  })
  const current =
    learning.find((card) => card.due <= view.now)?.id ??
    remainingQueue[0] ??
    learning[0]?.id ??
    null
  const pending = new Set([...remainingQueue, ...learning.map((card) => card.id)])
  return { current, done: sessionReviews.length, total: sessionReviews.length + pending.size }
}
