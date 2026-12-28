import type { DeckSettings } from '../schemas/content.ts'
import type { CardRow, DeckRow, PresetRow, ReviewRow, ScheduleRow } from '../tables.ts'
import { deckLineage, inDeckListOrder } from '../domain/decks.ts'
import { byNewOrder, newCardOrder } from '../domain/positions.ts'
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

interface Sm2Settings {
  startingEase: number
  easyBonus: number
  hardMultiplier: number
  intervalModifier: number
  lapseMultiplier: number
  minimumLapseInterval: number
  graduatingInterval: number
  easyInterval: number
}

const SM2_DEFAULTS: Sm2Settings = {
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
  fsrsWeights: readonly number[] | null
}

export interface SchedulerDefaults {
  scheduler: 'fsrs' | 'sm2'
  desiredRetention: number
  learningSteps: readonly string[]
  maxInterval: number
  dayStart: string
}

export const MATURE_DAYS = 21

export const isMature = (state: SchedulingState | null | undefined): boolean =>
  state?.state === 'review' && state.interval >= MATURE_DAYS

export const STRUGGLING_LAPSES = 3

export const SCHEDULER_DEFAULTS: SchedulerDefaults = {
  scheduler: 'fsrs',
  desiredRetention: 0.9,
  learningSteps: ['1m', '10m'],
  maxInterval: 36500,
  dayStart: '04:00',
}

export interface StudyDefaults extends SchedulerDefaults {
  buryRelated: boolean
  /** Minutes. */
  learnAhead: number
  timeZone: string
}

export const DEFAULT_NEW_PER_DAY = 20
const DEFAULT_MAX_REVIEWS_PER_DAY = 200
export const DEFAULT_ORDER: StudyOrder = 'reviewsFirst'

export type StudySettingsSource = 'preset' | 'parent' | 'review'

type Settings = { [K in keyof EffectiveDeckSettings]?: EffectiveDeckSettings[K] | null }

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

function over(base: EffectiveDeckSettings, values: Settings): EffectiveDeckSettings {
  const resolved = { ...base } as Record<string, unknown>
  for (const key of Object.keys(base)) {
    const value = (values as Record<string, unknown>)[key]
    if (value !== null && value !== undefined) resolved[key] = value
  }
  return resolved as unknown as EffectiveDeckSettings
}

function presetOf(presets: ReadonlyMap<string, PresetRow>, deck: DeckRow | undefined) {
  const preset = deck?.presetId ? presets.get(deck.presetId) : undefined
  return preset && !preset.deleted ? preset : undefined
}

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
    relearningSteps: relearningOverride(decks, presets, deck) ?? resolved.learningSteps.slice(-1),
  }
}

function inheritedDeckSettings(
  decks: ReadonlyMap<string, DeckRow>,
  deckId: string,
  defaults: SchedulerDefaults,
  presets: ReadonlyMap<string, PresetRow>,
): { from: StudySettingsSource; values: EffectiveDeckSettings } {
  const deck = decks.get(deckId)
  const preset = presetOf(presets, deck)
  const parentId = preset ? null : inheritedFrom(decks, deck)
  if (preset) return { from: 'preset', values: effectivePresetSettings(preset.settings, defaults) }
  if (parentId)
    return { from: 'parent', values: effectiveDeckSettings(decks, parentId, defaults, presets) }
  return { from: 'review', values: effectivePresetSettings({}, defaults) }
}

const deckInheritsFromParent = (
  decks: ReadonlyMap<string, DeckRow>,
  deckId: string,
  presets: ReadonlyMap<string, PresetRow>,
): boolean => {
  const deck = decks.get(deckId)
  return !presetOf(presets, deck) && inheritedFrom(decks, deck) !== null
}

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

function inheritedFrom(decks: ReadonlyMap<string, DeckRow>, deck: DeckRow | undefined) {
  return deck?.settings.inheritFromParent && deck.parentId && decks.has(deck.parentId)
    ? deck.parentId
    : null
}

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

export interface StudyView {
  now: number
  today: string
  dayEnd: number
  defaults: StudyDefaults
  decks: ReadonlyMap<string, DeckRow>
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  reviewsByCard: ReadonlyMap<string, readonly ReviewRow[]>
  kindOf(review: ReviewRow): ReviewKind
  states: ReadonlyMap<string, SchedulingState | null>
  settingsOf(deckId: string): EffectiveDeckSettings
  inheritedOf(deckId: string): ReturnType<typeof inheritedDeckSettings>
  inheritsFromParent(deckId: string): boolean
  presetOf(deckId: string): PresetRow | undefined
  schedulerOf(deckId: string): Scheduler
  stateFor(card: CardRow): SchedulingState | null
  dueOf(cardId: string): number
  lastAtOf(cardId: string): number | null | undefined
  heldUntil(cardId: string): number | null
  dayOf(ms: number): string
  readonly studied: StudiedCounts
}

export interface StudiedCounts {
  new: ReadonlyMap<string, number>
  review: ReadonlyMap<string, number>
}

export function createStudyView(input: {
  now: number
  defaults: StudyDefaults
  decks: readonly DeckRow[]
  presets: readonly PresetRow[]
  cards: readonly CardRow[]
  reviews: readonly ReviewRow[]
  kinds: ReadonlyMap<string, ReviewKind>
  schedules: readonly ScheduleRow[]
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
    inheritedOf: (deckId) => inheritedDeckSettings(decks, deckId, defaults, presets),
    inheritsFromParent: (deckId) => deckInheritsFromParent(decks, deckId, presets),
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

export const isBuried = (card: { buriedUntil: number | null }, now: number): boolean =>
  card.buriedUntil !== null && card.buriedUntil > now

interface AvailabilityFacts {
  inactive: boolean
  buriedUntil: number | null
  state: SchedulingState | null
  heldUntil: number | null
  lastAt: number | null | undefined
}

interface Availability {
  dueKind: QueueKind | null
  /**
   * Review cards and interday learning cards (Anki's queue 3) from their due day's start; other
   * learning cards at their due time; a buried card not before its burial ends.
   */
  availableAt: number | null
  buried: boolean
  interday: boolean
}

type StudyDay = Pick<StudyView, 'now' | 'dayEnd' | 'dayOf' | 'defaults'>

function availabilityOf(facts: AvailabilityFacts, day: StudyDay): Availability {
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

export function dueKind(view: StudyView, card: CardRow): QueueKind | null {
  return availability(view, card).dueKind
}

export interface DailyQueue {
  queue: string[]
  counts: { review: number; learning: number; new: number }
}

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

export type LimitedKind = 'new' | 'review'

export const dailyLimit = (
  settings: Pick<EffectiveDeckSettings, 'newPerDay' | 'maxReviewsPerDay'>,
  kind: LimitedKind,
): number => (kind === 'new' ? settings.newPerDay : settings.maxReviewsPerDay)

export function dailyAllowance({
  decks,
  settingsOf,
  studied,
}: Pick<StudyView, 'decks' | 'settingsOf' | 'studied'>) {
  const used = { new: new Map<string, number>(), review: new Map<string, number>() }
  const lineages = new Map<string, string[]>()
  const lineageOf = (deckId: string) => {
    let lineage = lineages.get(deckId)
    if (!lineage)
      lineages.set(deckId, (lineage = deckLineage(decks, deckId).map((deck) => deck.id)))
    return lineage
  }
  const use = (kind: LimitedKind, deckId: string, count = 1) => {
    for (const id of lineageOf(deckId)) used[kind].set(id, (used[kind].get(id) ?? 0) + count)
  }
  for (const kind of ['new', 'review'] as const)
    for (const [deckId, count] of studied[kind]) use(kind, deckId, count)
  return {
    left: (kind: LimitedKind, deckId: string): number =>
      Math.min(
        ...lineageOf(deckId).map(
          (id) => dailyLimit(settingsOf(id), kind) - (used[kind].get(id) ?? 0),
        ),
      ),
    use,
  }
}

function inNewOrder(decks: ReadonlyMap<string, DeckRow>, cards: readonly CardRow[]): CardRow[] {
  const place = new Map(inDeckListOrder([...decks.values()]).map((deck, i) => [deck.id, i]))
  const placeOf = (card: CardRow) => place.get(card.deckId) ?? -1
  const reached = new Map<string, string>()
  return cards
    .toSorted((a, b) => placeOf(a) - placeOf(b) || byNewOrder(a, b))
    .map((card) => {
      const top = deckLineage(decks, card.deckId).at(-1)?.id ?? card.deckId
      const order = newCardOrder(card)
      const before = reached.get(top) ?? ''
      const turn = order > before ? order : before
      reached.set(top, turn)
      return { card, turn }
    })
    .toSorted((a, b) => (a.turn < b.turn ? -1 : a.turn > b.turn ? 1 : 0))
    .map(({ card }) => card)
}

export function buildDailyQueue(
  view: StudyView,
  cards: readonly CardRow[],
  order: StudyOrder,
): DailyQueue {
  const allowance = dailyAllowance(view)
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

  // Siblings of a card answered today were buried as it was graded; one unburied by hand comes back.
  const usedNotes = new Set<string>()
  const pick = (list: CardRow[], kind: LimitedKind) =>
    list.filter((card) => {
      if (allowance.left(kind, card.deckId) <= 0) return false
      if (view.defaults.buryRelated) {
        if (usedNotes.has(card.noteId)) return false
        usedNotes.add(card.noteId)
      }
      allowance.use(kind, card.deckId)
      return true
    })
  const pickedReviews = pick(byDue, 'review')
  const pickedNew = pick(inNewOrder(view.decks, fresh), 'new')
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
  current: string | null
  done: number
  total: number
  nextDueAt: number | null
  upcoming: string[]
}

const CUSTOM_SESSION_LIMIT = 1000

// As Anki. Good and Easy end the card for the session.
export const PREVIEW_DELAYS = { again: 60_000, hard: 600_000 } as const

const available = (view: StudyView, card: CardRow) => !card.suspended && !isBuried(card, view.now)

const dayStartAfter = (view: StudyView, days: number) =>
  studyDayStart(addDays(view.today, days), view.defaults.timeZone, view.defaults.dayStart)

export function buildCustomQueue(
  view: StudyView,
  cards: readonly CardRow[],
  preset: CustomPreset,
): string[] {
  const state = (card: CardRow) => view.states.get(card.id) ?? null
  const isNew = (card: CardRow) => (state(card)?.state ?? 'new') === 'new'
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

interface Returning {
  id: string
  due: number
  early: boolean
}

// Picked as of when the position began, as Anki picks on answer: a session read again later
// shows the same card though a learning step ended meanwhile.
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
  // A revealed card stays until graded, unless buried, suspended or deleted meanwhile.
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

type Revealed = { cardId: string; position: number }

const UPCOMING = 2

export function sessionProgress(
  view: StudyView,
  session: {
    id: string
    queue: readonly string[]
    custom?: CustomStudy | undefined
    revealed?: Revealed | null | undefined
    startedAt?: number | undefined
  },
  inScope: readonly CardRow[],
): SessionProgress {
  if (session.custom) return customProgress(view, session)
  const sessionReviews = view.reviews.filter((review) => review.sessionId === session.id)
  const seen = new Set(sessionReviews.map((review) => review.cardId))
  const live = new Map(inScope.map((card) => [card.id, card]))
  // A held card isn't learned ahead. An interday learning card comes from its day's start.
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

function positionSince(
  view: StudyView,
  session: { startedAt?: number | undefined },
  sessionReviews: readonly { at: number }[],
): number {
  let since = session.startedAt ?? view.now
  for (const review of sessionReviews) since = Math.max(since, review.at)
  return since
}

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
