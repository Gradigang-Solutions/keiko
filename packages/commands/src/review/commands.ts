import {
  DAY_MS,
  DEFAULT_ORDER,
  buildDailyQueue,
  interactionTypes,
  ratings,
  reviewScope,
  sessionProgress,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { entityId, requireCard } from '../content/lookup.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import { activeSession, cardsInScope, loadStudyView, reviewsInSession } from './load.ts'

function view(ctx: CommandContext): Promise<StudyView> {
  return loadStudyView(ctx.synced, ctx.settings, ctx.clock.now(), ctx.clock.timeZone)
}

async function requireSession(ctx: CommandContext) {
  const session = await activeSession(ctx.local)
  if (!session) throw new CommandError('failed', 'No review session in progress')
  return session
}

/** When something next becomes due in these cards (a new day when only new cards wait). */
function nextDueAt(study: StudyView, cards: ReturnType<typeof cardsInScope>): number | null {
  let next: number | null = null
  for (const card of cards) {
    if (card.suspended) continue
    const state = study.states.get(card.id)
    const due = !state || state.state === 'new' ? study.dayEnd : state.due
    if (due > study.now && (next === null || due < next)) next = due
  }
  return next
}

export const reviewStart = defineCommand({
  id: 'review.start',
  title: 'Start review',
  schema: z.object({ scope: reviewScope }),
  flags: ['L', 'H'],
  keys: 'Space',
  keysScope: 'home',
  async execute(
    { scope },
    ctx,
  ): Promise<{ sessionId: string; total: number } | { empty: true; nextDueAt: number | null }> {
    const previous = await activeSession(ctx.store)
    if (previous) await ctx.store.emit('SessionEnded', previous.id, { at: ctx.clock.now() })

    const study = await view(ctx)
    const cards = cardsInScope(study, scope)
    const order = scope.kind === 'deck' ? study.settingsOf(scope.deckId).order : DEFAULT_ORDER
    const { queue } = buildDailyQueue(study, cards, order)
    const sessionId = ctx.ids.next()
    const progress = sessionProgress(study, { id: sessionId, queue }, cards)
    if (progress.current === null) return { empty: true, nextDueAt: nextDueAt(study, cards) }
    await ctx.store.emit('SessionStarted', sessionId, { scope, queue, startedAt: ctx.clock.now() })
    return { sessionId, total: progress.total }
  },
})

export const reviewReveal = defineCommand({
  id: 'review.reveal',
  title: 'Show answer',
  flags: ['L', 'H'],
  keys: 'Space',
  keysScope: 'review',
  async isEnabled(ctx) {
    const session = await activeSession(ctx.local)
    if (!session) return false
    return session.revealed?.position !== (await reviewsInSession(ctx.store, session.id)) + 1
  },
  async execute(_params, ctx) {
    const session = await requireSession(ctx)
    const study = await view(ctx)
    const { current, done } = sessionProgress(study, session, cardsInScope(study, session.scope))
    if (current === null) throw new CommandError('failed', 'The session is complete')
    await ctx.store.emit('SessionRevealed', session.id, {
      cardId: current,
      position: done + 1,
      at: ctx.clock.now(),
    })
    return { cardId: current }
  },
})

export const reviewGrade = defineCommand({
  id: 'review.grade',
  replay: 'events',
  title: 'Grade card',
  schema: z.object({
    rating: z.enum(ratings),
    durationMs: z.number().int().min(0),
    revealMs: z.number().int().min(0),
  }),
  flags: ['S', 'U', 'H'],
  async isEnabled(ctx) {
    const session = await activeSession(ctx.local)
    if (!session?.revealed) return false
    return session.revealed.position === (await reviewsInSession(ctx.store, session.id)) + 1
  },
  async execute({ rating, durationMs, revealMs }, ctx) {
    const session = await requireSession(ctx)
    const before = await view(ctx)
    const scope = cardsInScope(before, session.scope)
    const { current, done } = sessionProgress(before, session, scope)
    const revealed = session.revealed
    if (current === null || revealed?.cardId !== current || revealed.position !== done + 1) {
      throw new CommandError('failed', 'Reveal the answer before grading')
    }
    await requireCard(ctx.synced, current)
    const interactions = (await ctx.synced.all('interactions')).filter(
      (i) => i.sessionId === session.id && i.cardId === current,
    )
    await ctx.store.emit('ReviewRecorded', current, {
      reviewId: ctx.ids.next(),
      sessionId: session.id,
      rating,
      at: ctx.clock.now(),
      durationMs,
      revealMs,
      position: done + 1,
      panelsOpened: [...new Set(interactions.map((i) => i.type))],
      previousState: before.states.get(current)?.state ?? 'new',
    })

    const after = await view(ctx)
    const state = after.states.get(current)!
    const next = sessionProgress(after, session, cardsInScope(after, session.scope))
    return {
      ...(next.current ? { nextCardId: next.current } : {}),
      intervalDays: Math.max(0, (state.due - after.now) / DAY_MS),
      sessionComplete: next.current === null,
    }
  },
  undo: undoByRevert,
})

export const reviewEnd = defineCommand({
  id: 'review.end',
  title: 'End session',
  flags: ['L', 'H'],
  keys: 'Escape',
  keysScope: 'review',
  isEnabled: async (ctx) => (await activeSession(ctx.local)) !== undefined,
  async execute(_params, ctx) {
    const session = await requireSession(ctx)
    await ctx.store.emit('SessionEnded', session.id, { at: ctx.clock.now() })
    return { sessionId: session.id, reviewed: await reviewsInSession(ctx.synced, session.id) }
  },
})

export const reviewEventRecord = defineCommand({
  id: 'review.event.record',
  replay: 'events',
  title: 'Record review interaction',
  schema: z.object({
    sessionId: entityId,
    cardId: entityId,
    type: z.enum(interactionTypes),
    at: z.number().optional(),
  }),
  flags: ['S', 'H'],
  async execute({ sessionId, cardId, type, at }, ctx) {
    await requireCard(ctx.store, cardId)
    await ctx.store.emit('ReviewInteractionRecorded', cardId, {
      interactionId: ctx.ids.next(),
      sessionId,
      type,
      at: at ?? ctx.clock.now(),
    })
  },
})
