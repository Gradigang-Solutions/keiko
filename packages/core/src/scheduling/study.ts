import type { DeckSettings } from '../schemas/content.ts'
import type { CardRow, DeckRow, PresetRow, ReviewRow, ScheduleRow } from '../tables.ts'
import { byNewOrder } from '../domain/positions.ts'
import { addDays, nextStudyDayStart, studyDay, studyDayStart } from '../domain/time.ts'
import {
  reviewKind,
  type CustomPreset,
  type CustomStudy,
  type ReviewKind,
} from '../schemas/review.ts'
import { byReplayOrder, createScheduler, dueWithHold } from './index.ts'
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
/** Interval (days) from which a card counts as mature. */
export const MATURE_DAYS = 21

/** Whether a card in this state is mature: in review, with an interval of `MATURE_DAYS` or more. */
export const isMature = (state: SchedulingState | null | undefined): boolean =>
  state?.state === 'review' && state.interval >= MATURE_DAYS

/** Lapses from which a card shows as one the user struggles with (its lapses marked). */
export const STRUGGLING_LAPSES = 3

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

/**
 * The preset a deck studies with: its own live preset; otherwise, if it inherits, its parent's
 * effective preset; otherwise none. What `preset:` search, preset counts, a preset change's reach
 * and the digests read, the same chain `effectiveDeckSettings` follows.
 */
export function effectivePresetOf(
  decks: ReadonlyMap<string, DeckRow>,
  presets: ReadonlyMap<string, PresetRow>,
  deckId: string,
): PresetRow | undefined {
  const seen = new Set<string>()
  for (let deck = decks.get(deckId); deck && !seen.has(deck.id);) {
    seen.add(deck.id)
    const preset = presetOf(presets, deck)
    if (preset) return preset
    const parentId = inheritedFrom(decks, deck)
    deck = parentId ? decks.get(parentId) : undefined
  }
  return undefined
}

/**
 * What a deck using only this preset gets (`settings`: the preset's own, perhaps edited and not
 * saved yet): its values, else the global ones (`defaults`). As `effectiveDeckSettings` resolves a
 * deck with this preset and nothing of its own.
 */
export function effectivePresetSettings(
  settings: Settings,
  defaults: SchedulerDefaults,
): EffectiveDeckSettings {
  const resolved = over(globalSettings(defaults), settings)
  return {
    ...resolved,
    relearningSteps: settings.relearningSteps ?? resolved.learningSteps.slice(-1),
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
  /**
   * How one of these reviews counts: by the state the replay of its card found it in
   * (`reviewKinds`), not the grading device's view, so every device counts the same.
   */
  kindOf(review: ReviewRow): ReviewKind
  states: ReadonlyMap<string, SchedulingState | null>
  settingsOf(deckId: string): EffectiveDeckSettings
  /** The live preset a deck studies with, its own or inherited (`effectivePresetOf`). */
  presetOf(deckId: string): PresetRow | undefined
  schedulerOf(deckId: string): Scheduler
  /** A card's schedule, deleted cards included (`states` holds live cards). */
  stateFor(card: CardRow): SchedulingState | null
  /** When a studied card is next due for the queue: its due time, or later while held back. */
  dueOf(cardId: string): number
  /**
   * When a card's schedule last changed (`ScheduleRow.lastAt`: a scheduled review or a schedule
   * change), null if never; undefined for a card whose row this read didn't load.
   */
  lastAtOf(cardId: string): number | null | undefined
  /** Until when a crammed learning card is held back (`ScheduleRow.heldUntil`), or null. */
  heldUntil(cardId: string): number | null
  dayOf(ms: number): string
  /**
   * New and review cards studied today per deck, against the daily limits (`studiedToday`): what
   * the read that loaded today's queue counted, else counted from the reviews and cards loaded.
   */
  readonly studied: StudiedCounts
}

/** Cards studied today per deck id, by the limit they count against. */
export interface StudiedCounts {
  new: ReadonlyMap<string, number>
  review: ReadonlyMap<string, number>
}

export function createStudyView(input: {
  now: number
  defaults: StudyDefaults
  decks: readonly DeckRow[]
  /** Every preset (decks resolve their settings through them). */
  presets: readonly PresetRow[]
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  /** The `reviewKinds` rows of these reviews (or more), by review id. */
  kinds: ReadonlyMap<string, ReviewKind>
  /** The schedules projection's rows (live and deleted cards). */
  schedules: readonly ScheduleRow[]
  /** Today's studied counts, when the read counted them (deleted cards' answers included). */
  studied?: StudiedCounts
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
  /** Each deck's scheduler, shared by the decks whose parameters are the same. */
  const deckSchedulers = new Map<string, Scheduler>()
  const schedulerOf = (deckId: string) => {
    const known = deckSchedulers.get(deckId)
    if (known) return known
    const params: SchedulerParams = schedulerParams(settingsOf(deckId), defaults.dayStart)
    const key = JSON.stringify(params)
    let scheduler = schedulerCache.get(key)
    if (!scheduler) schedulerCache.set(key, (scheduler = createScheduler(params)))
    deckSchedulers.set(deckId, scheduler)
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
  const states = new Map<string, SchedulingState | null>()
  for (const card of input.cards) states.set(card.id, stateFor(card))
  const dayOf = (ms: number) => studyDay(ms, defaults.timeZone, defaults.dayStart)
  const dueOf = (cardId: string) => {
    const row = schedules.get(cardId)
    return row?.state ? dueWithHold(row.state.due, row.heldUntil) : 0
  }
  let studied = input.studied
  return {
    now,
    today: dayOf(now),
    dayEnd: nextStudyDayStart(now, defaults.timeZone, defaults.dayStart),
    defaults,
    decks,
    cards: input.cards,
    reviews: input.reviews,
    reviewsByCard,
    kindOf: (review) => reviewKind(review, input.kinds),
    states,
    settingsOf,
    presetOf: (deckId: string) => effectivePresetOf(decks, presets, deckId),
    schedulerOf,
    stateFor,
    dueOf,
    lastAtOf: (cardId) => {
      const row = schedules.get(cardId)
      return row ? row.lastAt : undefined
    },
    heldUntil: (cardId: string) => schedules.get(cardId)?.heldUntil ?? null,
    dayOf,
    get studied() {
      if (studied) return studied
      const today = dayOf(now)
      const cardById = new Map(input.cards.map((card) => [card.id, card]))
      return (studied = studiedToday(
        input.reviews.flatMap((review) => {
          const card = cardById.get(review.cardId)
          return card && dayOf(review.at) === today ? [{ review, card }] : []
        }),
        (review) => reviewKind(review, input.kinds),
      ))
    },
  }
}

export type QueueKind = 'new' | 'learning' | 'review'

/** Whether a card is buried now: its burial (`CardRow.buriedUntil`) ends after `now`. */
export const isBuried = (card: { buriedUntil: number | null }, now: number): boolean =>
  card.buriedUntil !== null && card.buriedUntil > now

/** What a card's availability is read from: its card row, or the copy its schedule row keeps. */
export interface AvailabilityFacts {
  /** Suspended or deleted: in no queue. */
  inactive: boolean
  buriedUntil: number | null
  state: SchedulingState | null
  /** A crammed learning card's hold (`ScheduleRow.heldUntil`). */
  heldUntil: number | null
  /** When its schedule last changed (`ScheduleRow.lastAt`), null if never. */
  lastAt: number | null | undefined
}

/**
 * When and how a card can be studied: the one rule the queue, counts, search, forecast, topics,
 * next due and export read.
 */
export interface Availability {
  /** What it is in today's queue: null when it isn't due today, or is suspended or buried. */
  dueKind: QueueKind | null
  /**
   * When it enters the queue: a review card, and a learning card whose step ends on a later study
   * day than it was answered (Anki's interday learning), at the start of its due study day; any
   * other learning card at its due time (a cram session's hold included); a buried one not before
   * its burial ends. Null for a new, suspended or deleted card.
   */
  availableAt: number | null
  buried: boolean
  /** A learning card counted, and shown, from its due day's start (Anki's queue 3). */
  interday: boolean
}

/** The study day a card's availability is read on. */
type StudyDay = Pick<StudyView, 'now' | 'dayEnd' | 'dayOf' | 'defaults'>

/** A card's availability on the study day `day` is read on (see `Availability`). */
export function availabilityOf(facts: AvailabilityFacts, day: StudyDay): Availability {
  const buried = isBuried(facts, day.now)
  const { state } = facts
  if (facts.inactive) return { dueKind: null, availableAt: null, buried, interday: false }
  if (!state || state.state === 'new') {
    return { dueKind: buried ? null : 'new', availableAt: null, buried, interday: false }
  }
  const due = dueWithHold(state.due, facts.heldUntil)
  const kind = state.state === 'review' ? 'review' : 'learning'
  const dueDay = day.dayOf(due)
  const interday = kind === 'learning' && (facts.lastAt == null || day.dayOf(facts.lastAt) < dueDay)
  const queued =
    kind === 'learning' && !interday
      ? due
      : studyDayStart(dueDay, day.defaults.timeZone, day.defaults.dayStart)
  return {
    dueKind: !buried && due < day.dayEnd ? kind : null,
    availableAt: buried ? Math.max(queued, facts.buriedUntil!) : queued,
    buried,
    interday,
  }
}

/** A card's availability, from the view's schedules. */
export function availability(view: StudyView, card: CardRow): Availability {
  return availabilityOf(
    {
      inactive: card.suspended || card.deleted,
      buriedUntil: card.buriedUntil,
      state: card.deleted ? view.stateFor(card) : (view.states.get(card.id) ?? null),
      heldUntil: view.heldUntil(card.id),
      lastAt: view.lastAtOf(card.id),
    },
    view,
  )
}

/**
 * A card's availability from its schedule row alone (`ScheduleRow.buriedUntil` is the card's
 * burial): for reads that never load the cards (forecast, topic figures, next due).
 */
export function scheduleAvailability(row: ScheduleRow, day: StudyDay): Availability {
  const studied = row.state !== null && row.state.state !== 'new'
  return availabilityOf(
    {
      inactive: row.counted === null || (studied ? row.due === null : row.newOrder === null),
      buriedUntil: row.buriedUntil,
      state: row.state,
      heldUntil: row.heldUntil,
      lastAt: row.lastAt,
    },
    day,
  )
}

/** What a card is today: null when it isn't due (or is suspended / buried). */
export function dueKind(view: StudyView, card: CardRow): QueueKind | null {
  return availability(view, card).dueKind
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
 * What today's reviews used: new and review cards per deck, against the daily limits. Crammed
 * reviews use neither.
 */
export function studiedToday(
  reviewed: Iterable<{ review: ReviewRow; card: CardRow }>,
  kindOf: (review: ReviewRow) => ReviewKind,
): StudiedCounts {
  const studied = { new: new Map<string, number>(), review: new Map<string, number>() }
  for (const { review, card } of reviewed) {
    const kind = kindOf(review)
    if (kind !== 'new' && kind !== 'review') continue
    studied[kind].set(card.deckId, (studied[kind].get(card.deckId) ?? 0) + 1)
  }
  return studied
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
  const { studied } = view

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
  const byCreation = fresh.toSorted(byNewOrder)

  // One card per note in a day's queue; the siblings of a card answered today are buried as it's
  // graded (`review.grade`), so they're out already, and one unburied by hand comes back.
  const usedNotes = new Set<string>()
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
  /** The queue's next cards after the current one (a few), for an interface to read ahead. */
  upcoming: string[]
}

/** At most this many cards in a custom session (Anki's filtered decks take a limit too). */
export const CUSTOM_SESSION_LIMIT = 1000

/**
 * When a preview answer (one that doesn't reschedule) brings its card back, as in Anki: Again
 * after a minute, Hard after ten. Good and Easy end the card for the session.
 */
export const PREVIEW_DELAYS = { again: 60_000, hard: 600_000 } as const

/** Whether a card can be studied now at all: not suspended, not buried. */
const available = (view: StudyView, card: CardRow) => !card.suspended && !isBuried(card, view.now)

/** When study day `today + days` starts. */
const dayStartAfter = (view: StudyView, days: number) =>
  studyDayStart(addDays(view.today, days), view.defaults.timeZone, view.defaults.dayStart)

/**
 * A custom session's cards, in study order, at most `CUSTOM_SESSION_LIMIT`: those of `cards` the
 * preset takes, suspended and buried ones left out. Daily limits don't apply (as in Anki's
 * filtered decks). `forgotten` reads the reviews the view loaded: load those of its days.
 */
export function buildCustomQueue(
  view: StudyView,
  cards: readonly CardRow[],
  preset: CustomPreset,
): string[] {
  const state = (card: CardRow) => view.states.get(card.id) ?? null
  const isNew = (card: CardRow) => (state(card)?.state ?? 'new') === 'new'
  // Studied cards by due time, then new ones in the new-card order.
  const studyOrder = (a: CardRow, b: CardRow) =>
    isNew(a) !== isNew(b)
      ? isNew(a)
        ? 1
        : -1
      : isNew(a)
        ? byNewOrder(a, b)
        : view.dueOf(a.id) - view.dueOf(b.id) || (a.id < b.id ? -1 : 1)
  const usable = cards.filter((card) => available(view, card))
  let picked: CardRow[]
  switch (preset.kind) {
    case 'due':
      picked = usable
        .filter((card) => {
          const kind = dueKind(view, card)
          return kind === 'review' || kind === 'learning'
        })
        .toSorted(studyOrder)
      break
    case 'forgotten': {
      const from = dayStartAfter(view, 1 - preset.days)
      const lapsed = new Map<string, number>()
      for (const review of view.reviews) {
        if (review.rating !== 'again' || review.at < from) continue
        lapsed.set(review.cardId, Math.max(lapsed.get(review.cardId) ?? 0, review.at))
      }
      picked = usable
        .filter((card) => lapsed.has(card.id))
        .toSorted((a, b) => lapsed.get(a.id)! - lapsed.get(b.id)! || (a.id < b.id ? -1 : 1))
      break
    }
    case 'ahead': {
      const until = dayStartAfter(view, preset.days + 1)
      picked = usable
        .filter((card) => state(card)?.state === 'review' && view.dueOf(card.id) < until)
        .toSorted(studyOrder)
      break
    }
    case 'previewNew': {
      const from = dayStartAfter(view, 1 - preset.days)
      picked = usable.filter((card) => isNew(card) && card.createdAt >= from).toSorted(studyOrder)
      break
    }
    case 'flag':
      picked = usable.filter((card) => card.flag === preset.flag).toSorted(studyOrder)
      break
  }
  return picked.slice(0, CUSTOM_SESSION_LIMIT).map((card) => card.id)
}

/** A card a session has seen that comes back: when, and whether it may come early. */
interface Returning {
  id: string
  due: number
  /** It may come early, within the learn-ahead limit, when nothing else is left. */
  early: boolean
}

/**
 * The next card from what's left: a returning card that is due, else the next unseen card, else
 * a returning card due within the learn-ahead limit. Done for now when only later ones are left.
 *
 * The card is picked as of `since`, when the session's position began (its last answer, or its
 * start), as Anki picks the next card when one is answered: a session read again later (each
 * minute, or a phone unlocked) shows the same card, though a learning step ended meanwhile. Only
 * when nothing was left then is it picked as of now: a card that came due since.
 */
function pickNext(
  view: StudyView,
  done: number,
  unseen: readonly string[],
  returning: readonly Returning[],
  revealed: Revealed | null | undefined,
  since: number,
): SessionProgress {
  const readyAt = (at: number) =>
    returning
      .filter(
        (card) =>
          card.due <= at || (card.early && card.due <= at + view.defaults.learnAhead * 60_000),
      )
      .toSorted((a, b) => a.due - b.due || (a.id < b.id ? -1 : 1))
  const pickAt = (at: number) => {
    const ready = readyAt(at)
    return ready.find((card) => card.due <= at)?.id ?? unseen[0] ?? ready[0]?.id ?? null
  }
  const ready = readyAt(view.now)
  const pending = new Set([...unseen, ...ready.map((card) => card.id)])
  // A card whose answer shows stays until it's graded, whatever came due meanwhile; one buried,
  // suspended or deleted meanwhile doesn't.
  const kept =
    revealed && revealed.position === done + 1 && pending.has(revealed.cardId)
      ? revealed.cardId
      : null
  const current = kept ?? pickAt(Math.min(since, view.now)) ?? pickAt(view.now)
  const later = returning.filter((card) => !ready.includes(card)).map((card) => card.due)
  return {
    current,
    done,
    total: done + pending.size,
    nextDueAt: current === null && later.length > 0 ? Math.min(...later) : null,
    upcoming: unseen.filter((id) => id !== current).slice(0, UPCOMING),
  }
}

/** The card whose answer shows in a session, at its position (`SessionRow.revealed`). */
type Revealed = { cardId: string; position: number }

/** How many of the next cards a session names ahead. */
const UPCOMING = 2

/**
 * Picks the next card of a session: a learning card that is due, else the next unseen queue card,
 * else a learning card due within the learn-ahead window. A custom session keeps to its own cards
 * (see `customProgress`).
 */
export function sessionProgress(
  view: StudyView,
  session: {
    id: string
    queue: readonly string[]
    custom?: CustomStudy | undefined
    revealed?: Revealed | null | undefined
    /** When it started; now when left out (a session about to start). */
    startedAt?: number | undefined
  },
  inScope: readonly CardRow[],
): SessionProgress {
  if (session.custom) return customProgress(view, session)
  const sessionReviews = view.reviews.filter((review) => review.sessionId === session.id)
  const seen = new Set(sessionReviews.map((review) => review.cardId))
  const live = new Map(inScope.map((card) => [card.id, card]))
  // A held card isn't learned ahead: it comes back when its hold ends. An interday learning card
  // comes from its study day's start, as the counts have it (`availability`).
  const returning = inScope.flatMap((card) => {
    const { dueKind: kind, availableAt } = availability(view, card)
    if (kind !== 'learning' || availableAt === null) return []
    return [{ id: card.id, due: availableAt, early: (view.heldUntil(card.id) ?? 0) <= view.now }]
  })
  const unseen = session.queue.filter((id) => {
    const card = live.get(id)
    return card !== undefined && !seen.has(id) && dueKind(view, card) !== null
  })
  return pickNext(
    view,
    sessionReviews.length,
    unseen,
    returning,
    session.revealed,
    positionSince(view, session, sessionReviews),
  )
}

/** When a session's current position began: its last answer, else its start. */
function positionSince(
  view: StudyView,
  session: { startedAt?: number | undefined },
  sessionReviews: readonly { at: number }[],
): number {
  let since = session.startedAt ?? view.now
  for (const review of sessionReviews) since = Math.max(since, review.at)
  return since
}

/**
 * A custom session's progress, over its own cards only (the view must hold them): each comes
 * once, then again only when its last answer in the session brings it back. A rescheduling
 * answer does when it leaves the card learning, due today; a preview answer after its delay
 * (`PREVIEW_DELAYS`), Good and Easy never.
 */
function customProgress(
  view: StudyView,
  session: {
    id: string
    queue: readonly string[]
    revealed?: Revealed | null | undefined
    startedAt?: number | undefined
  },
): SessionProgress {
  const sessionReviews = view.reviews
    .filter((review) => review.sessionId === session.id)
    .toSorted(byReplayOrder)
  const last = new Map(sessionReviews.map((review) => [review.cardId, review]))
  const cards = new Map(view.cards.map((card) => [card.id, card]))
  const usable = (id: string) => {
    const card = cards.get(id)
    return card !== undefined && available(view, card)
  }
  const returning: Returning[] = []
  for (const [id, review] of last) {
    if (!usable(id)) continue
    if (!review.scheduled) {
      const delay =
        review.rating === 'again' || review.rating === 'hard' ? PREVIEW_DELAYS[review.rating] : null
      if (delay !== null) returning.push({ id, due: review.at + delay, early: true })
      continue
    }
    const state = view.states.get(id)
    const learning = state?.state === 'learning' || state?.state === 'relearning'
    const { availableAt } = availability(view, cards.get(id)!)
    if (learning && availableAt !== null && view.dueOf(id) < view.dayEnd) {
      returning.push({ id, due: availableAt, early: true })
    }
  }
  const unseen = session.queue.filter((id) => !last.has(id) && usable(id))
  return pickNext(
    view,
    sessionReviews.length,
    unseen,
    returning,
    session.revealed,
    positionSince(view, session, sessionReviews),
  )
}
