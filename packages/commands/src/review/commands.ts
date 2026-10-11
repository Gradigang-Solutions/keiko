import {
  DAY_MS,
  DEFAULT_ORDER,
  buildDailyQueue,
  interactionTypes,
  nextStudyDayStart,
  ratings,
  reviewScope,
  sessionProgress,
  utcOffsetAt,
  type ReviewScope,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { entityId, newId, requireCard, requireKnownCard } from '../content/lookup.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import { cardsInScope, loadStudyView, reviewsInSession, scopeDecks, sessionCards } from './load.ts'

/**
 * Today's due and new cards in `scope`, and a session's cards and reviews: what grading and
 * starting a review read, whatever the size of the collection.
 */
function view(
  ctx: CommandContext,
  window: { scope: ReviewScope; session?: { id: string; queue: readonly string[] } },
): Promise<StudyView> {
  return loadStudyView(ctx.synced, ctx.settings, ctx.clock.now(), ctx.clock.timeZone, {
    today: true,
    scope: window.scope,
    ...(window.session ? { sessionId: window.session.id, queue: window.session.queue } : {}),
  })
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
    // From tomorrow: today's learning cards are all loaded, and reviews due today are due now.
    const [due] = await ctx.synced.range('schedules', 'deckDue', {
      prefix: deckId,
      from: study.dayEnd,
      limit: 1,
    })
    if (due?.due != null && (next === null || due.due < next)) next = due.due
    const [fresh] = await ctx.synced.range('schedules', 'deckNew', { prefix: deckId, limit: 1 })
    if (fresh && (next === null || study.dayEnd < next)) next = study.dayEnd
  }
  return next
}

const sessionId = entityId

/** A session of this device (sessions are device-local; a grade names its session). */
async function requireSession(ctx: CommandContext, id: string) {
  const session = await ctx.local.get('sessions', id)
  if (!session) throw new CommandError('notFound', `No review session ${id}`)
  return session
}

/** When something next becomes due in these cards (a new day when only new cards wait). */
function nextDueAt(study: StudyView, cards: ReturnType<typeof cardsInScope>): number | null {
  let next: number | null = null
  for (const card of cards) {
    if (card.suspended) continue
    const state = study.states.get(card.id)
    let due = !state || state.state === 'new' ? study.dayEnd : state.due
    if (card.buriedUntil !== null) due = Math.max(due, card.buriedUntil)
    if (due > study.now && (next === null || due < next)) next = due
  }
  return next
}

export const reviewStart = defineCommand({
  id: 'review.start',
  title: 'Start review',
  schema: z.object({
    scope: reviewScope,
    /** Chosen by the caller to make retries safe; generated otherwise. */
    sessionId: newId.optional(),
  }),
  flags: ['L', 'H'],
  keys: 'Space',
  keysScope: 'home',
  async execute(
    { scope, sessionId: requested },
    ctx,
  ): Promise<{ sessionId: string; total: number } | { empty: true; nextDueAt: number | null }> {
    const existing = requested ? await ctx.store.get('sessions', requested) : undefined
    if (existing) {
      const study = await view(ctx, { scope: existing.scope, session: existing })
      const progress = sessionProgress(study, existing, sessionCards(study, existing.scope))
      return { sessionId: existing.id, total: progress.total }
    }
    const study = await view(ctx, { scope })
    const cards = cardsInScope(study, scope)
    const order = scope.kind === 'deck' ? study.settingsOf(scope.deckId).order : DEFAULT_ORDER
    const { queue } = buildDailyQueue(study, cards, order)
    const id = requested ?? ctx.ids.next('session')
    const progress = sessionProgress(study, { id, queue }, cards)
    if (progress.current === null) {
      return { empty: true, nextDueAt: await nextDueAfter(ctx, study, scope) }
    }
    await ctx.store.emit('SessionStarted', id, { scope, queue, startedAt: ctx.clock.now() })
    return { sessionId: id, total: progress.total }
  },
})

const cardInSession = z.object({ sessionId, cardId: entityId })

export const reviewReveal = defineCommand({
  id: 'review.reveal',
  title: 'Show answer',
  schema: cardInSession,
  flags: ['L', 'H'],
  keys: 'Space',
  keysScope: 'review',
  async execute({ sessionId: id, cardId }, ctx) {
    const session = await requireSession(ctx, id)
    await requireCard(ctx.synced, cardId)
    const position = (await reviewsInSession(ctx.synced, id)) + 1
    if (session.revealed?.cardId === cardId && session.revealed.position === position)
      return { cardId }
    await ctx.store.emit('SessionRevealed', id, { cardId, position, at: ctx.clock.now() })
    return { cardId }
  },
})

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
  }),
  flags: ['S', 'U', 'H'],
  // A synced fact: `sessionId` only groups reviews; nothing here depends on this device's
  // session, so a rebase (or the server) can re-run it anywhere.
  async execute(
    { sessionId: id, cardId, rating, durationMs, revealMs, reviewId, reschedule = true },
    ctx,
  ) {
    const card = await requireKnownCard(ctx.synced, cardId)
    const recorded = await ctx.synced.get('reviews', reviewId)
    if (recorded && recorded.cardId !== cardId) {
      throw new CommandError('failed', `Review ${reviewId} is already a review of another card`)
    }
    if (!recorded) {
      const interactions = (await ctx.synced.where('interactions', 'sessionId', id)).filter(
        (i) => i.cardId === cardId,
      )
      const previousState = (await ctx.synced.get('schedules', cardId))?.state?.state ?? 'new'
      await ctx.store.emit('ReviewRecorded', cardId, {
        reviewId,
        sessionId: id,
        rating,
        at: ctx.clock.now(),
        durationMs,
        revealMs,
        position: (await ctx.synced.where('reviews', 'sessionId', id)).length + 1,
        panelsOpened: [...new Set(interactions.map((i) => i.type))],
        previousState,
        utcOffset: utcOffsetAt(ctx.clock.now(), ctx.clock.timeZone),
        scheduled: reschedule,
      })
      // A learning card answered without rescheduling is still due: it's done for the day (as
      // Anki's preview cards leave once answered), buried like any card set aside for today.
      if (!reschedule && (previousState === 'learning' || previousState === 'relearning')) {
        const dayStart = await ctx.settings.get('general.dayStart')
        const buriedUntil = nextStudyDayStart(ctx.clock.now(), ctx.clock.timeZone, dayStart)
        if (card.buriedUntil !== buriedUntil) {
          await ctx.store.emit('CardBuried', cardId, { buriedUntil, previous: card.buriedUntil })
        }
      }
    }
    const state = (await ctx.synced.get('schedules', cardId))?.state ?? null
    // The next card comes from this device's session, when it has one: one study view, after.
    const session = await ctx.local.get('sessions', id)
    const after = session ? await view(ctx, { scope: session.scope, session }) : null
    const next =
      session && after ? sessionProgress(after, session, sessionCards(after, session.scope)) : null
    return {
      ...(next?.current ? { nextCardId: next.current } : {}),
      intervalDays: state ? Math.max(0, (state.due - ctx.clock.now()) / DAY_MS) : 0,
      sessionComplete: next ? next.current === null : true,
    }
  },
  undo: undoByRevert,
})

export const reviewEnd = defineCommand({
  id: 'review.end',
  title: 'End session',
  schema: z.object({ sessionId }),
  flags: ['L', 'H'],
  keys: 'Escape',
  keysScope: 'review',
  async execute({ sessionId: id }, ctx) {
    const session = await requireSession(ctx, id)
    if (session.endedAt === null) await ctx.store.emit('SessionEnded', id, { at: ctx.clock.now() })
    return { sessionId: id, reviewed: await reviewsInSession(ctx.synced, id) }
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
  flags: ['S', 'H'],
  // A synced fact, like a grade: no lookup of this device's session.
  async execute({ sessionId: id, cardId, type, at, interactionId }, ctx) {
    await requireKnownCard(ctx.store, cardId)
    if (interactionId && (await ctx.store.get('interactions', interactionId))) return
    await ctx.store.emit('ReviewInteractionRecorded', cardId, {
      interactionId: interactionId ?? ctx.ids.next('interaction'),
      sessionId: id,
      type,
      at: at ?? ctx.clock.now(),
    })
  },
})
