import type { DeckSettings } from '../events/content.ts'
import type { CardRow, DeckRow, PresetRow, ReviewRow, ScheduleRow } from '../projections/tables.ts'
import { nextStudyDayStart, studyDay } from '../domain/time.ts'
import { reviewKind } from '../events/review.ts'
import { createScheduler } from './index.ts'
import type { Scheduler, SchedulerParams, SchedulingState } from './types.ts'

export type StudyOrder = NonNullable<DeckSettings['order']>

/** Anki's SM-2 settings (see `PresetSettings`), resolved. */
export interface Sm2Settings {
  startingEase: number
  easyBonus: number
  hardMultiplier: number
  intervalModifier: number
  lapseMultiplier: number
  minimumLapseInterval: number
  graduatingInterval: number
  easyInterval: number
}

/** Anki's defaults. */
export const SM2_DEFAULTS: Sm2Settings = {
  startingEase: 2.5,
  easyBonus: 1.3,
  hardMultiplier: 1.2,
  intervalModifier: 1,
  lapseMultiplier: 0,
  minimumLapseInterval: 1,
  graduatingInterval: 1,
  easyInterval: 4,
}

export interface EffectiveDeckSettings extends Sm2Settings {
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

/** Global scheduler settings decks inherit when nothing overrides them. */
export interface SchedulerDefaults {
  scheduler: 'fsrs' | 'sm2'
  desiredRetention: number
  learningSteps: readonly string[]
  maxInterval: number
  dayStart: string
}

/**
 * The global scheduler settings' values when never set (`settings.review.*`). Here, not in the
 * settings catalog, because the schedules projection needs them too.
 */
export const SCHEDULER_DEFAULTS: SchedulerDefaults = {
  scheduler: 'fsrs',
  desiredRetention: 0.9,
  learningSteps: ['1m', '10m'],
  maxInterval: 36500,
  dayStart: '04:00',
}

/** Global values decks inherit when nothing overrides them, and the day's boundaries. */
export interface StudyDefaults extends SchedulerDefaults {
  buryRelated: boolean
  /** Minutes: a learning card due this soon comes early when nothing else is left. */
  learnAhead: number
  timeZone: string
}

export const DEFAULT_NEW_PER_DAY = 20
export const DEFAULT_MAX_REVIEWS_PER_DAY = 200
export const DEFAULT_ORDER: StudyOrder = 'reviewsFirst'

type Settings = { [K in keyof EffectiveDeckSettings]?: EffectiveDeckSettings[K] | null }

/** The global settings, as a deck with nothing set resolves them. */
function globalSettings(defaults: SchedulerDefaults): EffectiveDeckSettings {
  return {
    newPerDay: DEFAULT_NEW_PER_DAY,
    maxReviewsPerDay: DEFAULT_MAX_REVIEWS_PER_DAY,
    scheduler: defaults.scheduler,
    desiredRetention: defaults.desiredRetention,
    order: DEFAULT_ORDER,
    learningSteps: defaults.learningSteps,
    relearningSteps: defaults.learningSteps.slice(-1),
    maxInterval: defaults.maxInterval,
    fsrsWeights: null,
    ...SM2_DEFAULTS,
  }
}

/** `values` where set, `base` elsewhere. */
function over(base: EffectiveDeckSettings, values: Settings): EffectiveDeckSettings {
  const resolved = { ...base } as Record<string, unknown>
  for (const key of Object.keys(base)) {
    const value = (values as Record<string, unknown>)[key]
    if (value !== null && value !== undefined) resolved[key] = value
  }
  return resolved as unknown as EffectiveDeckSettings
}

/** The live preset a deck uses, if any. */
function presetOf(presets: ReadonlyMap<string, PresetRow>, deck: DeckRow | undefined) {
  const preset = deck?.presetId ? presets.get(deck.presetId) : undefined
  return preset && !preset.deleted ? preset : undefined
}

/**
 * A deck's settings, per setting: its own override; then, if it uses a preset, the preset's
 * value, then the global one; otherwise, if it inherits, its parent's resolved value; otherwise
 * the global one (data.md §2). Relearning steps nobody sets are the deck's last learning step.
 */
export function effectiveDeckSettings(
  decks: ReadonlyMap<string, DeckRow>,
  deckId: string,
  defaults: SchedulerDefaults,
  presets: ReadonlyMap<string, PresetRow> = new Map(),
): EffectiveDeckSettings {
  const deck = decks.get(deckId)
  const preset = presetOf(presets, deck)
  const parentId = preset ? null : inheritedFrom(decks, deck)
  const base = preset
    ? over(globalSettings(defaults), preset.settings)
    : parentId
      ? effectiveDeckSettings(decks, parentId, defaults, presets)
      : globalSettings(defaults)
  const { inheritFromParent: _inherit, ...own } = deck?.settings ?? { inheritFromParent: false }
  const resolved = over(base, own)
  return {
    ...resolved,
    // Relearning defaults to the last learning step of the steps this deck ends up with, unless
    // the deck, its preset or a deck it inherits from sets relearning steps.
    relearningSteps: relearningOverride(decks, presets, deck) ?? resolved.learningSteps.slice(-1),
  }
}

/** The parent a deck inherits its settings from, if it does. */
function inheritedFrom(decks: ReadonlyMap<string, DeckRow>, deck: DeckRow | undefined) {
  return deck?.settings.inheritFromParent && deck.parentId && decks.has(deck.parentId)
    ? deck.parentId
    : null
}

/** Relearning steps set (not defaulted) by a deck, its preset, or the decks it inherits from. */
function relearningOverride(
  decks: ReadonlyMap<string, DeckRow>,
  presets: ReadonlyMap<string, PresetRow>,
  deck: DeckRow | undefined,
): readonly string[] | null {
  if (deck?.settings.relearningSteps) return deck.settings.relearningSteps
  const preset = presetOf(presets, deck)
  if (preset) return preset.settings.relearningSteps
  const parentId = inheritedFrom(decks, deck)
  return parentId ? relearningOverride(decks, presets, decks.get(parentId)) : null
}

/** What a deck's scheduler is built from, with the global day start. */
export function schedulerParams(
  settings: EffectiveDeckSettings,
  dayStart: string,
): SchedulerParams {
  return {
    kind: settings.scheduler,
    desiredRetention: settings.desiredRetention,
    maxInterval: settings.maxInterval,
    learningSteps: settings.learningSteps,
    relearningSteps: settings.relearningSteps,
    weights: settings.fsrsWeights,
    dayStart,
    sm2: {
      startingEase: settings.startingEase,
      easyBonus: settings.easyBonus,
      hardMultiplier: settings.hardMultiplier,
      intervalModifier: settings.intervalModifier,
      lapseMultiplier: settings.lapseMultiplier,
      minimumLapseInterval: settings.minimumLapseInterval,
      graduatingInterval: settings.graduatingInterval,
      easyInterval: settings.easyInterval,
    },
  }
}

/**
 * Everything study queries and commands need, read once: each card's scheduling state (from the
 * schedules projection), the reviews loaded for this read, and the day's boundaries.
 */
export interface StudyView {
  now: number
  today: string
  /** When the next study day starts. */
  dayEnd: number
  defaults: StudyDefaults
  decks: ReadonlyMap<string, DeckRow>
  cards: readonly CardRow[]
  /** The reviews this read loaded: all of them, or a window (today's, a session's). */
  reviews: readonly ReviewRow[]
  reviewsByCard: ReadonlyMap<string, readonly ReviewRow[]>
  states: ReadonlyMap<string, SchedulingState | null>
  settingsOf(deckId: string): EffectiveDeckSettings
  schedulerOf(deckId: string): Scheduler
  /** A card's schedule, deleted cards included (`states` holds live cards). */
  stateFor(card: CardRow): SchedulingState | null
  /** A new card's place in creation order (see `ScheduleRow.newOrder`). */
  newOrderOf(cardId: string): string
  /** When a studied card is next due for the queue: its due time, or later while held back. */
  dueOf(cardId: string): number
  /** Until when a crammed learning card is held back (`ScheduleRow.heldUntil`), or null. */
  heldUntil(cardId: string): number | null
  dayOf(ms: number): string
}

export function createStudyView(input: {
  now: number
  defaults: StudyDefaults
  decks: readonly DeckRow[]
  /** Every preset (decks resolve their settings through them). */
  presets: readonly PresetRow[]
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  /** The schedules projection's rows (live and deleted cards). */
  schedules: readonly ScheduleRow[]
}): StudyView {
  const { now, defaults } = input
  const decks = new Map(input.decks.map((deck) => [deck.id, deck]))
  const presets = new Map(input.presets.map((preset) => [preset.id, preset]))
  const settingsCache = new Map<string, EffectiveDeckSettings>()
  const schedulerCache = new Map<string, Scheduler>()
  const settingsOf = (deckId: string) => {
    let settings = settingsCache.get(deckId)
    if (!settings)
      settingsCache.set(
        deckId,
        (settings = effectiveDeckSettings(decks, deckId, defaults, presets)),
      )
    return settings
  }
  const schedulerOf = (deckId: string) => {
    const params: SchedulerParams = schedulerParams(settingsOf(deckId), defaults.dayStart)
    const key = JSON.stringify(params)
    let scheduler = schedulerCache.get(key)
    if (!scheduler) schedulerCache.set(key, (scheduler = createScheduler(params)))
    return scheduler
  }
  const reviewsByCard = new Map<string, ReviewRow[]>()
  for (const review of input.reviews) {
    const list = reviewsByCard.get(review.cardId)
    if (list) list.push(review)
    else reviewsByCard.set(review.cardId, [review])
  }
  const schedules = new Map(input.schedules.map((row) => [row.id, row]))
  const stateFor = (card: CardRow) => schedules.get(card.id)?.state ?? null
  // Past every key: a card the index doesn't hold sorts last.
  const newOrderOf = (cardId: string) => schedules.get(cardId)?.newOrder ?? '\uffff'
  const states = new Map<string, SchedulingState | null>()
  for (const card of input.cards) states.set(card.id, stateFor(card))
  const dayOf = (ms: number) => studyDay(ms, defaults.timeZone, defaults.dayStart)
  const dueOf = (cardId: string) => {
    const row = schedules.get(cardId)
    return Math.max(row?.state?.due ?? 0, row?.heldUntil ?? 0)
  }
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
    newOrderOf,
    dueOf,
    heldUntil: (cardId: string) => schedules.get(cardId)?.heldUntil ?? null,
    dayOf,
  }
}

export type QueueKind = 'new' | 'learning' | 'review'

/** What a card is today: null when it isn't due (or is suspended / buried). */
export function dueKind(view: StudyView, card: CardRow): QueueKind | null {
  if (card.suspended || (card.buriedUntil !== null && card.buriedUntil > view.now)) return null
  const state = view.states.get(card.id) ?? null
  if (!state || state.state === 'new') return 'new'
  if (view.dueOf(card.id) >= view.dayEnd) return null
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
 * What today's reviews used: new and review cards per deck, against the daily limits, and the notes
 * studied, which burying related cards keeps out of the queue. Crammed reviews use neither.
 */
export function studiedToday(reviewed: Iterable<{ review: ReviewRow; card: CardRow }>) {
  const studied = { new: new Map<string, number>(), review: new Map<string, number>() }
  const notes = new Set<string>()
  for (const { review, card } of reviewed) {
    const kind = reviewKind(review)
    if (kind === 'cram') continue
    notes.add(card.noteId)
    if (kind !== 'new' && kind !== 'review') continue
    studied[kind].set(card.deckId, (studied[kind].get(card.deckId) ?? 0) + 1)
  }
  return { studied, notes }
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
  const cardById = new Map(view.cards.map((card) => [card.id, card]))
  const { studied, notes: notesToday } = studiedToday(
    view.reviews.flatMap((review) => {
      const card = cardById.get(review.cardId)
      return card && view.dayOf(review.at) === view.today ? [{ review, card }] : []
    }),
  )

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
  // Creation order, as the new-card index reads it: the creating run, its position, then the id.
  const creation = (card: CardRow) => `${view.newOrderOf(card.id)}|${card.id}`
  const byCreation = fresh.toSorted((a, b) => (creation(a) < creation(b) ? -1 : 1))

  const usedNotes = new Set(view.defaults.buryRelated ? notesToday : [])
  const taken = { new: new Map<string, number>(), review: new Map<string, number>() }
  const pick = (list: CardRow[], kind: 'new' | 'review') =>
    list.filter((card) => {
      const limit =
        kind === 'new'
          ? view.settingsOf(card.deckId).newPerDay
          : view.settingsOf(card.deckId).maxReviewsPerDay
      const used = (studied[kind].get(card.deckId) ?? 0) + (taken[kind].get(card.deckId) ?? 0)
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
  /**
   * When the session is complete but learning cards are due later today, beyond the learn-ahead
   * limit: when the first is due. As in Anki, the session is done for now; each comes back once
   * it's due (in this session if it's still open). Null otherwise.
   */
  nextDueAt: number | null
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
  const dueToday = inScope
    .filter((card) => dueKind(view, card) === 'learning')
    .map((card) => ({ id: card.id, due: view.dueOf(card.id) }))
  // A held card isn't learned ahead: it comes back when its hold ends.
  const now = (card: { id: string; due: number }) =>
    card.due <= view.now + view.defaults.learnAhead * 60_000 &&
    (view.heldUntil(card.id) ?? 0) <= view.now
  const learning = dueToday.filter(now).toSorted((a, b) => a.due - b.due || (a.id < b.id ? -1 : 1))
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
  const later = dueToday.filter((card) => !now(card)).map((card) => card.due)
  return {
    current,
    done: sessionReviews.length,
    total: sessionReviews.length + pending.size,
    nextDueAt: current === null && later.length > 0 ? Math.min(...later) : null,
  }
}
