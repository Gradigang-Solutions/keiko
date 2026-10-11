import {
  createStudyView,
  DAY_MS,
  effectiveDeckSettings,
  nextStudyDayStart,
  studyDay,
  type DeckRow,
  type RangeValue,
  type ReviewRow,
  type ScheduleRow,
  type CardRow,
  type ReadTables,
  type ReviewScope,
  type SessionRow,
  type StudyView,
} from '@keiko/core'
import { deckSubtree, liveCards, liveDecks } from '../content/lookup.ts'
import { CommandError } from '../errors.ts'
import type { SettingsReader } from '../settings/read.ts'

/**
 * What a read loads. `all`: every card, schedule and review (stats, search). Otherwise only what
 * the window names, so the cost follows what's due today, not the collection:
 * - `today`: today's due and new cards (from the due and new-card indexes, per deck in `scope`,
 *   new cards only up to each deck's remaining daily limit) and today's reviews;
 * - `sessionId` / `queue`: a session's reviews and the cards it queued;
 * - `cardIds`: these cards and their reviews;
 * - `allCards`: every live card and schedule, and no reviews (per-deck and per-topic stats).
 */
export type StudyWindow =
  | 'all'
  | {
      today?: true
      scope?: ReviewScope
      sessionId?: string
      queue?: readonly string[]
      cardIds?: readonly string[]
      allCards?: true
    }

/** Reads what study needs from the synced store and settings, at `now` in `timeZone`. */
export async function loadStudyView(
  synced: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
  window: StudyWindow,
): Promise<StudyView> {
  const defaults = {
    scheduler: await settings.get('review.scheduler'),
    desiredRetention: await settings.get('review.retention'),
    learningSteps: await settings.get('review.learningSteps'),
    maxInterval: await settings.get('review.maxInterval'),
    buryRelated: await settings.get('review.buryRelated'),
    dayStart: await settings.get('general.dayStart'),
    timeZone,
  }
  const decks = await liveDecks(synced)
  // Few: every deck resolves its settings through them.
  const presets = await synced.all('presets')
  if (window === 'all') {
    return createStudyView({
      now,
      defaults,
      decks,
      presets,
      cards: await liveCards(synced),
      reviews: await synced.all('reviews'),
      schedules: await synced.all('schedules'),
    })
  }

  const reviews = new Map<string, ReviewRow>()
  const schedules = new Map<string, ScheduleRow>()
  /** Cards read so far, each once. */
  const read = new Map<string, CardRow | undefined>()
  const cardOf = async (id: string) => {
    if (!read.has(id)) read.set(id, await synced.get('cards', id))
    return read.get(id)
  }
  const wanted = new Set<string>(window.queue ?? [])
  for (const id of window.cardIds ?? []) {
    wanted.add(id)
    for (const review of await synced.where('reviews', 'cardId', id)) reviews.set(review.id, review)
  }
  if (window.sessionId) {
    for (const review of await synced.where('reviews', 'sessionId', window.sessionId)) {
      reviews.set(review.id, review)
    }
  }
  if (window.today) {
    const dayEnd = nextStudyDayStart(now, timeZone, defaults.dayStart)
    const today = studyDay(now, timeZone, defaults.dayStart)
    const from = studyDayStart(now, timeZone, defaults.dayStart)
    for (const review of await synced.range('reviews', 'at', { from })) {
      reviews.set(review.id, review)
    }
    const deckMap = new Map(decks.map((deck) => [deck.id, deck]))
    const presetMap = new Map(presets.map((preset) => [preset.id, preset]))
    const inScope = scopeDecks(decks, window.scope ?? { kind: 'all' })
    // New and review cards studied today count against each deck's daily limits.
    const studied = { new: new Map<string, number>(), review: new Map<string, number>() }
    // When burying related cards, the queue takes one card per note, never one of a note
    // studied today: a card counts towards a limit only if its note is still free.
    const notes = new Set<string>()
    for (const review of reviews.values()) {
      if (studyDay(review.at, timeZone, defaults.dayStart) !== today) continue
      // Crammed cards neither use today's limits nor bury their notes.
      if (!review.scheduled) continue
      const card = await cardOf(review.cardId)
      if (!card) continue
      notes.add(card.noteId)
      const kind = review.previousState
      if (kind !== 'new' && kind !== 'review') continue
      studied[kind].set(card.deckId, (studied[kind].get(card.deckId) ?? 0) + 1)
    }
    const usable = (card: CardRow) => {
      if (card.buriedUntil !== null && card.buriedUntil > now) return false
      if (!defaults.buryRelated) return true
      if (notes.has(card.noteId)) return false
      notes.add(card.noteId)
      return true
    }
    // Every learning card due today (few), then each deck's earliest-due reviews up to its
    // remaining limit, then its next new cards up to that limit: what today's queue can take,
    // in the order the queue takes them (reviews before new cards claim their notes).
    for (const deckId of inScope) {
      const learning = await synced.range('schedules', 'deckLearning', {
        prefix: deckId,
        to: dayEnd,
      })
      for (const row of learning) schedules.set(row.id, row)
    }
    for (const kind of ['review', 'new'] as const) {
      for (const deckId of inScope) {
        const limits = effectiveDeckSettings(deckMap, deckId, defaults, presetMap)
        const limit = kind === 'review' ? limits.maxReviewsPerDay : limits.newPerDay
        const left = limit - (studied[kind].get(deckId) ?? 0)
        const reading = { cardOf, usable, into: schedules }
        if (kind === 'review') await readUpTo(synced, reading, 'deckReview', deckId, left, dayEnd)
        else await readUpTo(synced, reading, 'deckNew', deckId, left, undefined)
      }
    }
  }
  if (window.allCards) {
    return createStudyView({
      now,
      defaults,
      decks,
      presets,
      cards: await liveCards(synced),
      reviews: [...reviews.values()],
      schedules: await synced.all('schedules'),
    })
  }
  for (const review of reviews.values()) wanted.add(review.cardId)
  for (const id of schedules.keys()) wanted.add(id)
  const cards: CardRow[] = []
  for (const id of wanted) {
    const card = await cardOf(id)
    if (!card) continue
    if (!schedules.has(id)) {
      const row = await synced.get('schedules', id)
      if (row) schedules.set(id, row)
    }
    if (!card.deleted) cards.push(card)
  }
  return createStudyView({
    now,
    defaults,
    decks,
    presets,
    cards,
    reviews: [...reviews.values()],
    schedules: [...schedules.values()],
  })
}

/**
 * When the study day containing `now` began (DST-safe: walks the day boundaries). Two days back
 * is at most three boundaries away; a boundary that doesn't move forward is a bug, and throws
 * rather than looping.
 */
function studyDayStart(now: number, timeZone: string, dayStart: string): number {
  let start = nextStudyDayStart(now - 2 * DAY_MS, timeZone, dayStart)
  for (let step = 0; step < 4; step++) {
    const next = nextStudyDayStart(start, timeZone, dayStart)
    if (next > now) return start
    if (next <= start) break
    start = next
  }
  throw new Error(`No study day start found for ${now} in ${timeZone} at ${dayStart}`)
}

/** The decks a scope covers. */
export function scopeDecks(decks: readonly DeckRow[], scope: ReviewScope): string[] {
  if (scope.kind === 'all') return decks.map((deck) => deck.id)
  if (!decks.some((deck) => deck.id === scope.deckId)) return []
  return scope.includeSubdecks === false
    ? [scope.deckId]
    : deckSubtree(decks, scope.deckId).map((deck) => deck.id)
}

/**
 * A deck's first rows of an ordered index (its earliest-due reviews, its next new cards), page
 * by page, until `wanted` of them are `usable` today (not buried, nor a sibling the queue skips)
 * or there are no more.
 */
async function readUpTo(
  synced: ReadTables,
  read: {
    cardOf: (id: string) => Promise<CardRow | undefined>
    usable: (card: CardRow) => boolean
    into: Map<string, ScheduleRow>
  },
  index: 'deckReview' | 'deckNew',
  deckId: string,
  wanted: number,
  to: number | undefined,
) {
  let usable = 0
  let after: { value: RangeValue; id: string } | undefined
  const field = index === 'deckReview' ? 'reviewDue' : 'newOrder'
  while (usable < wanted) {
    // A small margin, so a page that holds a few unusable cards still fills the limit.
    const limit = wanted - usable + 10
    const page = await synced.range('schedules', index, {
      prefix: deckId,
      limit,
      ...(to === undefined ? {} : { to }),
      ...(after ? { after } : {}),
    })
    for (const row of page) {
      read.into.set(row.id, row)
      const card = await read.cardOf(row.id)
      if (card && read.usable(card)) usable++
    }
    const last = page.at(-1)
    if (page.length < limit || !last) break
    after = { value: last[field]!, id: last.id }
  }
}

/**
 * Cards a session still covers. Unlike `cardsInScope`, a deck deleted since (on another device)
 * isn't an error: the session just has nothing left from it, so grading and showing the session
 * go on.
 */
export function sessionCards(view: StudyView, scope: ReviewScope): CardRow[] {
  if (scope.kind === 'deck' && !view.decks.has(scope.deckId)) return []
  return cardsInScope(view, scope)
}

/** Cards a scope covers: all cards, or a deck with (by default) its subdecks. */
export function cardsInScope(view: StudyView, scope: ReviewScope): CardRow[] {
  if (scope.kind === 'all') return [...view.cards]
  if (!view.decks.has(scope.deckId)) throw new CommandError('notFound', `No deck ${scope.deckId}`)
  const deckIds = new Set(
    scope.includeSubdecks === false
      ? [scope.deckId]
      : deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id),
  )
  return view.cards.filter((card) => deckIds.has(card.deckId))
}

/**
 * Whether a review is going on right now: a session started in the current study day and not
 * ended. An abandoned session (app closed mid-review) stops counting the next day.
 */
export async function reviewInProgress(
  local: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
): Promise<boolean> {
  const session = await activeSession(local)
  if (!session) return false
  const dayStart = await settings.get('general.dayStart')
  return studyDay(session.startedAt, timeZone, dayStart) === studyDay(now, timeZone, dayStart)
}

/** The session in progress on this device, if any. */
export async function activeSession(local: ReadTables): Promise<SessionRow | undefined> {
  return (await local.all('sessions'))
    .filter((session) => session.endedAt === null)
    .toSorted((a, b) => b.startedAt - a.startedAt)[0]
}

export async function reviewsInSession(synced: ReadTables, sessionId: string): Promise<number> {
  return (await synced.where('reviews', 'sessionId', sessionId)).length
}
