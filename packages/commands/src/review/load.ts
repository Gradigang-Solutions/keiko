import {
  createStudyView,
  type ScheduleCache,
  studyDay,
  type CardRow,
  type ReadTables,
  type ReviewScope,
  type SessionRow,
  type StudyView,
} from '@keiko/core'
import { deckSubtree, liveCards, liveDecks } from '../content/lookup.ts'
import { CommandError } from '../errors.ts'
import type { SettingsReader } from '../settings/read.ts'

/** Reads everything study needs from the synced store and settings, at `now` in `timeZone`. */
export async function loadStudyView(
  synced: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
  cache: ScheduleCache,
): Promise<StudyView> {
  return createStudyView({
    cache,
    now,
    defaults: {
      scheduler: await settings.get('review.scheduler'),
      desiredRetention: await settings.get('review.retention'),
      learningSteps: await settings.get('review.learningSteps'),
      maxInterval: await settings.get('review.maxInterval'),
      buryRelated: await settings.get('review.buryRelated'),
      dayStart: await settings.get('general.dayStart'),
      timeZone,
    },
    decks: await liveDecks(synced),
    cards: await liveCards(synced),
    reviews: await synced.all('reviews'),
  })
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
