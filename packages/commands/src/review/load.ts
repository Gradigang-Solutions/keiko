import {
  createStudyView,
  dailyAllowance,
  effectiveDeckSettings,
  inDeckListOrder,
  nextStudyDayStart,
  studyDay,
  studyDayStart,
  studiedToday,
  isBuried,
  reviewKind,
  type DeckRow,
  type StudiedCounts,
  type RangeValue,
  type ReviewRow,
  type ScheduleRow,
  type CardRow,
  type ReadTables,
  type ReviewScope,
  type SessionRow,
  type StudyView,
  isWithinTopic,
  readReviewKinds,
  sessionProgress,
} from '@keiko/core'
import { deckSubtree, liveCards, liveDecks, requireTopic } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { searchCards } from '../content/search.ts'
import { CommandError } from '../errors.ts'
import type { SettingsReader } from '../settings/read.ts'

// Reads only what the window names, so the cost follows what's due today, not the collection.
export type StudyWindow =
  | 'all'
  | {
      today?: true
      scope?: ReviewScope
      sessionId?: string
      queue?: readonly string[]
      cardIds?: readonly string[]
      allCards?: true
      reviewsSince?: number
    }

export async function loadStudyView(
  synced: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
  window: StudyWindow,
): Promise<StudyView> {
  const values = await settings.getMany([
    'review.scheduler',
    'review.retention',
    'review.learningSteps',
    'review.maxInterval',
    'review.buryRelated',
    'review.learnAhead',
    'general.dayStart',
  ])
  const defaults = {
    scheduler: values['review.scheduler'],
    desiredRetention: values['review.retention'],
    learningSteps: values['review.learningSteps'],
    maxInterval: values['review.maxInterval'],
    buryRelated: values['review.buryRelated'],
    learnAhead: values['review.learnAhead'],
    dayStart: values['general.dayStart'],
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
      kinds: new Map((await synced.all('reviewKinds')).map((row) => [row.id, row.kind])),
      schedules: await synced.all('schedules'),
    })
  }

  const reviews = new Map<string, ReviewRow>()
  let studied: StudiedCounts | undefined
  const schedules = new Map<string, ScheduleRow>()
  const read = new Map<string, CardRow | undefined>()
  const readCards = async (ids: Iterable<string>) => {
    const unread = [...new Set(ids)].filter((id) => !read.has(id))
    const rows = await synced.getMany('cards', unread)
    unread.forEach((id, i) => read.set(id, rows[i]))
  }
  const wanted = new Set<string>(window.queue ?? [])
  const cardIds = window.cardIds ?? []
  for (const id of cardIds) wanted.add(id)
  for (const review of (await synced.whereMany('reviews', 'cardId', cardIds)).flat()) {
    reviews.set(review.id, review)
  }
  if (window.reviewsSince !== undefined) {
    for (const review of await synced.range('reviews', 'at', { from: window.reviewsSince })) {
      reviews.set(review.id, review)
    }
  }
  if (window.sessionId) {
    for (const review of await synced.where('reviews', 'sessionId', window.sessionId)) {
      reviews.set(review.id, review)
    }
  }
  if (window.today) {
    const dayEnd = nextStudyDayStart(now, timeZone, defaults.dayStart)
    const today = studyDay(now, timeZone, defaults.dayStart)
    const from = studyDayStart(today, timeZone, defaults.dayStart)
    for (const review of await synced.range('reviews', 'at', { from })) {
      reviews.set(review.id, review)
    }
    const deckMap = new Map(decks.map((deck) => [deck.id, deck]))
    const presetMap = new Map(presets.map((preset) => [preset.id, preset]))
    const scoped = new Set(scopeDecks(decks, window.scope ?? { kind: 'all' }))
    const inScope = inDeckListOrder(decks).flatMap((deck) => (scoped.has(deck.id) ? [deck.id] : []))
    // A card deleted since still counts against today's limits, as in Anki's counters.
    const reviewedToday = [...reviews.values()].filter(
      (review) => studyDay(review.at, timeZone, defaults.dayStart) === today,
    )
    await readCards(reviewedToday.map((review) => review.cardId))
    const reviewed: { review: ReviewRow; card: CardRow }[] = []
    for (const review of reviewedToday) {
      const card = read.get(review.cardId)
      if (card) reviewed.push({ review, card })
    }
    const kinds = await readReviewKinds(synced, reviewedToday)
    const counted = (studied = studiedToday(reviewed, (review) => reviewKind(review, kinds)))
    // Siblings of today's answers are already buried rows (`review.grade`).
    const notes = new Set<string>()
    const usable = (card: CardRow) => {
      if (isBuried(card, now)) return false
      if (!defaults.buryRelated) return true
      if (notes.has(card.noteId)) return false
      notes.add(card.noteId)
      return true
    }
    // Learning cards, then reviews, then new cards, each up to what the limits leave: the
    // queue's order, so reviews claim their notes first.
    for (const deckId of inScope) {
      const learning = await synced.range('schedules', 'deckLearning', {
        prefix: deckId,
        to: dayEnd,
      })
      for (const row of learning) schedules.set(row.id, row)
    }
    const allowance = dailyAllowance({
      decks: deckMap,
      settingsOf: (deckId) => effectiveDeckSettings(deckMap, deckId, defaults, presetMap),
      studied: counted,
    })
    for (const kind of ['review', 'new'] as const) {
      for (const deckId of inScope) {
        const left = allowance.left(kind, deckId)
        const reading = { cards: read, readCards, usable, into: schedules }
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
      kinds: await readReviewKinds(synced, [...reviews.values()]),
      schedules: await synced.all('schedules'),
    })
  }
  for (const review of reviews.values()) wanted.add(review.cardId)
  for (const id of schedules.keys()) wanted.add(id)
  await readCards(wanted)
  const unscheduled = [...wanted].filter((id) => read.get(id) && !schedules.has(id))
  const rows = await synced.getMany('schedules', unscheduled)
  rows.forEach((row) => row && schedules.set(row.id, row))
  const cards: CardRow[] = []
  for (const id of wanted) {
    const card = read.get(id)
    if (card && !card.deleted) cards.push(card)
  }
  return createStudyView({
    now,
    defaults,
    decks,
    presets,
    cards,
    reviews: [...reviews.values()],
    kinds: await readReviewKinds(synced, [...reviews.values()]),
    schedules: [...schedules.values()],
    ...(studied ? { studied } : {}),
  })
}

export function loadSessionView(
  synced: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
  session: Pick<SessionRow, 'id' | 'scope' | 'queue' | 'custom'>,
): Promise<StudyView> {
  const window = session.custom
    ? { sessionId: session.id, queue: session.queue }
    : { today: true as const, scope: session.scope, sessionId: session.id, queue: session.queue }
  return loadStudyView(synced, settings, now, timeZone, window)
}

export function progressOf(
  view: StudyView,
  session: Pick<SessionRow, 'id' | 'scope' | 'queue' | 'custom' | 'revealed' | 'startedAt'>,
) {
  return sessionProgress(view, session, sessionCards(view, session.scope))
}

// A topic or search can reach any deck.
export function scopeDecks(decks: readonly DeckRow[], scope: ReviewScope): string[] {
  if (scope.kind === 'all' || scope.kind === 'topic' || scope.kind === 'search')
    return decks.map((deck) => deck.id)
  if (!decks.some((deck) => deck.id === scope.deckId)) return []
  return scope.includeSubdecks === false
    ? [scope.deckId]
    : deckSubtree(decks, scope.deckId).map((deck) => deck.id)
}

// Pages until `wanted` are usable today (not buried, nor a sibling the queue skips).
async function readUpTo(
  synced: ReadTables,
  read: {
    cards: ReadonlyMap<string, CardRow | undefined>
    readCards: (ids: Iterable<string>) => Promise<void>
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
    await read.readCards(page.map((row) => row.id))
    for (const row of page) {
      read.into.set(row.id, row)
      const card = read.cards.get(row.id)
      if (card && read.usable(card)) usable++
    }
    const last = page.at(-1)
    if (page.length < limit || !last) break
    after = { value: last[field]!, id: last.id }
  }
}

// A deck deleted since (on another device) isn't an error, so the session goes on.
function sessionCards(view: StudyView, scope: ReviewScope): CardRow[] {
  // A custom session's progress keeps to its own cards (`sessionProgress`).
  if (scope.kind === 'topic' || scope.kind === 'search') return []
  if (scope.kind === 'deck' && !view.decks.has(scope.deckId)) return []
  return cardsInScope(view, scope)
}

export function cardsInScope(view: StudyView, scope: ReviewScope): CardRow[] {
  if (scope.kind === 'all') return [...view.cards]
  if (scope.kind === 'topic' || scope.kind === 'search') {
    throw new CommandError('invalidParams', `A ${scope.kind} scope is for custom sessions`)
  }
  if (!view.decks.has(scope.deckId)) throw new CommandError('notFound', `No deck ${scope.deckId}`)
  const deckIds = new Set(
    scope.includeSubdecks === false
      ? [scope.deckId]
      : deckSubtree([...view.decks.values()], scope.deckId).map((deck) => deck.id),
  )
  return view.cards.filter((card) => deckIds.has(card.deckId))
}

export async function customCards(
  synced: ReadTables,
  view: StudyView,
  scope: ReviewScope,
): Promise<CardRow[]> {
  if (scope.kind === 'topic') {
    const topic = await requireTopic(synced, scope.topicId)
    return view.cards.filter((card) => card.tags.some((tag) => isWithinTopic(tag, topic.path)))
  }
  if (scope.kind === 'search') {
    return searchCards(synced, view, cardContents(synced, view.decks), scope.query)
  }
  return cardsInScope(view, scope)
}

// An abandoned session stops counting the next day.
export async function reviewInProgress(
  local: ReadTables,
  settings: SettingsReader,
  now: number,
  timeZone: string,
): Promise<boolean> {
  const session = await activeSession(local)
  return session ? sessionInProgress(session, settings, now, timeZone) : false
}

// One left open from an earlier day is ignored, not ended: the next session started ends it.
export async function sessionInProgress(
  session: SessionRow,
  settings: SettingsReader,
  now: number,
  timeZone: string,
): Promise<boolean> {
  if (session.endedAt !== null) return false
  const dayStart = await settings.get('general.dayStart')
  return studyDay(session.startedAt, timeZone, dayStart) === studyDay(now, timeZone, dayStart)
}

export async function activeSession(local: ReadTables): Promise<SessionRow | undefined> {
  return (await local.all('sessions'))
    .filter((session) => session.endedAt === null)
    .toSorted((a, b) => b.startedAt - a.startedAt)[0]
}

export async function reviewsInSession(synced: ReadTables, sessionId: string): Promise<number> {
  return (await synced.where('reviews', 'sessionId', sessionId)).length
}
