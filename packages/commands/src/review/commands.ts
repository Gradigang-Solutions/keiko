import {
  DAY_MS,
  DEFAULT_ORDER,
  availability,
  buildCustomQueue,
  buildDailyQueue,
  customStudy,
  interactionTypes,
  nextStudyDayStart,
  ratings,
  reviewScope,
  scheduleAvailability,
  sessionProgress,
  studyDayStart,
  utcOffsetAt,
  type CardRow,
  type ReviewScope,
  type SessionRow,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { entityId, newId, requireCard, requireKnownCard } from '../content/lookup.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  cardsInScope,
  customCards,
  loadSessionView,
  loadStudyView,
  progressOf,
  reviewsInSession,
  scopeDecks,
} from './load.ts'

/** Today's due and new cards in `scope`: what starting a review reads. */
function view(ctx: CommandContext, scope: ReviewScope): Promise<StudyView> {
  return loadStudyView(ctx.store, ctx.settings, ctx.clock.now(), ctx.clock.timeZone, {
    today: true,
    scope,
  })
}

/** What showing and grading `session` read (see `loadSessionView`). */
function sessionView(ctx: CommandContext, session: SessionRow): Promise<StudyView> {
  return loadSessionView(ctx.store, ctx.settings, ctx.clock.now(), ctx.clock.timeZone, session)
}

/**
 * When something next becomes due in `scope`, today's loaded cards first, then the due and
 * new-card indexes (one row per deck): the next study day when new cards wait.
 */
async function nextDueAfter(
  ctx: CommandContext,
  study: StudyView,
  scope: ReviewScope,
): Promise<number | null> {
  let next = nextDueAt(study, cardsInScope(study, scope))
  if (next !== null && next < study.dayEnd) return next
  for (const deckId of scopeDecks([...study.decks.values()], scope)) {
    const due = await firstDueAfter(ctx, study, deckId)
    if (due !== null && (next === null || due < next)) next = due
    // A card already due but not offered now (buried, over a limit, its note studied today) is
    // offered again by the next study day at the latest.
    const [overdue] = await ctx.store.range('schedules', 'deckDue', {
      prefix: deckId,
      to: study.now + 1,
      limit: 1,
    })
    if (overdue && (next === null || study.dayEnd < next)) next = study.dayEnd
    const [fresh] = await ctx.store.range('schedules', 'deckNew', { prefix: deckId, limit: 1 })
    if (fresh && (next === null || study.dayEnd < next)) next = study.dayEnd
  }
  return next
}

/**
 * When a deck's next card enters the queue after now, from its due index (`scheduleAvailability`:
 * a review or interday learning card at its due day's start, a buried one when its burial ends);
 * one due today but not offered now waits for the next study day. Rows come in due order, a page
 * at a time, until none can come sooner.
 */
async function firstDueAfter(ctx: CommandContext, study: StudyView, deckId: string) {
  const { now } = study
  const page = 32
  let next: number | null = null
  let after: { value: number; id: string } | undefined
  for (;;) {
    const rows = await ctx.store.range('schedules', 'deckDue', {
      prefix: deckId,
      from: now,
      limit: page,
      ...(after ? { after } : {}),
    })
    for (const row of rows) {
      if (row.due === null) return next
      // In due order: a card enters the queue no sooner than its due day's start, so once that
      // isn't sooner than the best found, no later row's is either.
      const dayStart = studyDayStart(
        study.dayOf(row.due),
        study.defaults.timeZone,
        study.defaults.dayStart,
      )
      if (next !== null && dayStart >= next) return next
      const { availableAt } = scheduleAvailability(row, study)
      if (availableAt === null) continue
      const at = availableAt > now ? availableAt : study.dayEnd
      if (next === null || at < next) next = at
    }
    if (rows.length < page) return next
    const last = rows.at(-1)!
    after = { value: last.due!, id: last.id }
  }
}

const sessionId = entityId

/** A session of this device (sessions are device-local; a grade names its session). */
async function requireSession(ctx: CommandContext, id: string) {
  const session = await ctx.store.get('sessions', id)
  if (!session) throw new CommandError('notFound', `No review session ${id}`)
  return session
}

/** When something next becomes due in these cards (a new day when only new cards wait). */
function nextDueAt(study: StudyView, cards: ReturnType<typeof cardsInScope>): number | null {
  let next: number | null = null
  for (const card of cards) {
    if (card.suspended) continue
    // When it enters the queue (`availability`); a new card the next study day, or when its
    // burial ends.
    const { availableAt } = availability(study, card)
    const due = availableAt ?? Math.max(study.dayEnd, card.buriedUntil ?? 0)
    if (due > study.now && (next === null || due < next)) next = due
  }
  return next
}

export const reviewStart = defineCommand({
  id: 'review.start',
  // The palette studies one deck, picked first.
  palette: { picks: 'deck' },
  title: 'Start review',
  schema: z
    .object({
      scope: reviewScope,
      /**
       * A custom session (Anki's Custom Study): the cards a preset takes from the scope, and
       * whether answers reschedule. Without it, today's queue for the scope.
       */
      custom: customStudy.optional(),
      /** Chosen by the caller to make retries safe; generated otherwise. */
      sessionId: newId.optional(),
    })
    .refine(
      ({ scope, custom }) => custom !== undefined || scope.kind === 'all' || scope.kind === 'deck',
      { message: 'A topic or search scope needs a custom session', path: ['custom'] },
    ),
  writes: true,
  undo: false,
  ai: 'never',
  keys: 'Space',
  keysScope: 'home',
  async execute(
    { scope, custom, sessionId: requested },
    ctx,
  ): Promise<{ sessionId: string; total: number } | { empty: true; nextDueAt: number | null }> {
    const existing = requested ? await ctx.store.get('sessions', requested) : undefined
    if (existing) {
      const progress = progressOf(await sessionView(ctx, existing), existing)
      return { sessionId: existing.id, total: progress.total }
    }
    if (custom) {
      // Every card (a topic or search reaches any deck), and the reviews a forgotten preset
      // looks back on, with a day to spare for the study day's start.
      const since =
        custom.preset.kind === 'forgotten'
          ? { reviewsSince: ctx.clock.now() - (custom.preset.days + 1) * DAY_MS }
          : {}
      const study = await loadStudyView(
        ctx.store,
        ctx.settings,
        ctx.clock.now(),
        ctx.clock.timeZone,
        { allCards: true, ...since },
      )
      const queue = buildCustomQueue(
        study,
        await customCards(ctx.store, study, scope),
        custom.preset,
      )
      if (queue.length === 0) return { empty: true, nextDueAt: null }
      const id = requested ?? ctx.ids.next()
      await ctx.store.put('sessions', {
        id,
        scope,
        queue,
        startedAt: ctx.clock.now(),
        custom,
        endedAt: null,
        revealed: null,
      })
      return { sessionId: id, total: queue.length }
    }
    const study = await view(ctx, scope)
    const cards = cardsInScope(study, scope)
    const order = scope.kind === 'deck' ? study.settingsOf(scope.deckId).order : DEFAULT_ORDER
    const { queue } = buildDailyQueue(study, cards, order)
    const id = requested ?? ctx.ids.next()
    const progress = sessionProgress(study, { id, queue }, cards)
    if (progress.current === null) {
      return { empty: true, nextDueAt: await nextDueAfter(ctx, study, scope) }
    }
    await ctx.store.put('sessions', {
      id,
      scope,
      queue,
      startedAt: ctx.clock.now(),
      endedAt: null,
      revealed: null,
    })
    return { sessionId: id, total: progress.total }
  },
})

const cardInSession = z.object({ sessionId, cardId: entityId })

export const reviewReveal = defineCommand({
  id: 'review.reveal',
  title: 'Show answer',
  schema: cardInSession,
  writes: true,
  undo: false,
  ai: 'never',
  keys: 'Space',
  keysScope: 'review',
  async execute({ sessionId: id, cardId }, ctx) {
    const session = await requireSession(ctx, id)
    await requireCard(ctx.store, cardId)
    const position = (await reviewsInSession(ctx.store, id)) + 1
    if (session.revealed?.cardId === cardId && session.revealed.position === position)
      return { cardId }
    await ctx.store.put('sessions', {
      ...session,
      revealed: { cardId, position, at: ctx.clock.now() },
    })
    return { cardId }
  },
})

export const reviewAnswerHide = defineCommand({
  id: 'review.answer.hide',
  title: 'Hide answer',
  schema: cardInSession,
  writes: true,
  undo: false,
  ai: 'never',
  /** Review's Undo on a revealed card: its question again, as before Show answer. */
  async execute({ sessionId: id, cardId }, ctx) {
    const session = await requireSession(ctx, id)
    if (session.revealed?.cardId !== cardId) return { cardId }
    await ctx.store.put('sessions', { ...session, revealed: null })
    return { cardId }
  },
})

/**
 * Bury related cards, as Anki does: an answered card's siblings (its note's other new and review
 * cards; learning ones go on) are buried until the next study day, so every screen and device sees
 * them buried, and undoing the answer unburies them.
 */
async function burySiblings(ctx: CommandContext, card: CardRow) {
  const until = nextStudyDayStart(
    ctx.clock.now(),
    ctx.clock.timeZone,
    await ctx.settings.get('general.dayStart'),
  )
  for (const sibling of await ctx.store.where('cards', 'noteId', card.noteId)) {
    if (sibling.id === card.id || sibling.deleted || sibling.suspended) continue
    if (sibling.buriedUntil !== null && sibling.buriedUntil >= until) continue
    const state = (await ctx.store.get('schedules', sibling.id))?.state?.state ?? 'new'
    if (state !== 'new' && state !== 'review') continue
    await ctx.store.put('cards', { ...sibling, buriedUntil: until })
  }
}

export const reviewGrade = defineCommand({
  id: 'review.grade',
  title: 'Grade card',
  schema: cardInSession.extend({
    rating: z.enum(ratings),
    durationMs: z.number().int().min(0),
    revealMs: z.number().int().min(0),
    /**
     * Required: the review screen makes a new one each time it shows a card, so a double press
     * or a retry records one review, while a learning card shown again gets a new one.
     */
    reviewId: newId,
    /**
     * False: the answer counts in stats and history but doesn't reschedule the card (Anki's
     * cramming; a cram or preview mode). Defaults to true.
     */
    reschedule: z.boolean().optional(),
    /**
     * The side panels opened while the card was shown (material, AI…), as the interface saw
     * them: the review's summary of how it went, for every device (the interactions stay here).
     */
    panelsOpened: z.array(z.enum(interactionTypes)).max(20).optional(),
  }),
  writes: true,
  ai: 'never',
  // A synced fact: `sessionId` only groups reviews; nothing here depends on this device's
  // session.
  async execute(
    {
      sessionId: id,
      cardId,
      rating,
      durationMs,
      revealMs,
      reviewId,
      reschedule = true,
      panelsOpened = [],
    },
    ctx,
  ) {
    const card = await requireKnownCard(ctx.store, cardId)
    const recorded = await ctx.store.get('reviews', reviewId)
    if (recorded && recorded.cardId !== cardId) {
      throw new CommandError('failed', `Review ${reviewId} is already a review of another card`)
    }
    if (!recorded) {
      const previousState = (await ctx.store.get('schedules', cardId))?.state?.state ?? 'new'
      await ctx.store.put('reviews', {
        id: reviewId,
        cardId,
        hlc: ctx.clock.hlc,
        index: ctx.clock.order(),
        sessionId: id,
        rating,
        at: ctx.clock.now(),
        durationMs,
        revealMs,
        position: (await ctx.store.where('reviews', 'sessionId', id)).length + 1,
        panelsOpened: [...new Set(panelsOpened)],
        previousState,
        utcOffset: utcOffsetAt(ctx.clock.now(), ctx.clock.timeZone),
        scheduled: reschedule,
      })
      // A preview's answers (no rescheduling) bury nothing, as Anki's.
      if (reschedule && (await ctx.settings.get('review.buryRelated')))
        await burySiblings(ctx, card)
    }
    const state = (await ctx.store.get('schedules', cardId))?.state ?? null
    // The next card is `review.current.get`'s, read once the grade is in: building today's queue
    // here too would read it twice per grade, inside the transaction.
    return { intervalDays: state ? Math.max(0, (state.due - ctx.clock.now()) / DAY_MS) : 0 }
  },
})

export const reviewEnd = defineCommand({
  id: 'review.end',
  // A sync never runs during a session: the one it held back.
  effects: ['syncAfter'],
  title: 'End session',
  schema: z.object({ sessionId }),
  writes: true,
  undo: false,
  ai: 'never',
  keys: 'Escape',
  keysScope: 'review',
  async execute({ sessionId: id }, ctx) {
    const session = await requireSession(ctx, id)
    if (session.endedAt === null) {
      await ctx.store.put('sessions', { ...session, endedAt: ctx.clock.now() })
    }
    return { sessionId: id, reviewed: await reviewsInSession(ctx.store, id) }
  },
})

export const reviewEventRecord = defineCommand({
  id: 'review.event.record',
  title: 'Record review interaction',
  schema: cardInSession.extend({
    type: z.enum(interactionTypes),
    at: z.number().optional(),
    /** Chosen by the caller to make retries safe; generated otherwise. */
    interactionId: newId.optional(),
  }),
  // This device's: how a session went here feeds `ai.session.analyze` here (storage.md §6). A
  // grade carries what other devices need (`panelsOpened`).
  writes: true,
  undo: false,
  ai: 'never',
  async execute({ sessionId: id, cardId, type, at, interactionId }, ctx) {
    await requireKnownCard(ctx.store, cardId)
    if (interactionId && (await ctx.store.get('interactions', interactionId))) return
    await ctx.store.put('interactions', {
      id: interactionId ?? ctx.ids.next(),
      cardId,
      sessionId: id,
      type,
      at: at ?? ctx.clock.now(),
    })
  },
})
