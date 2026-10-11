import { z } from 'zod'
import { ratings } from '../scheduling/types.ts'
import { defineEvent } from './define.ts'

export const reviewScope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({
    kind: z.literal('deck'),
    deckId: z.string().min(1),
    includeSubdecks: z.boolean().optional(),
  }),
])
export type ReviewScope = z.infer<typeof reviewScope>

export const interactionTypes = ['panelOpened', 'explainAsked', 'materialOpened', 'edited'] as const

export const reviewData = z.object({
  reviewId: z.string().min(1),
  sessionId: z.string().min(1),
  rating: z.enum(ratings),
  /** When the grade was given (ms); the HLC in `meta` orders reviews. */
  at: z.number(),
  /** Time on the card, question to grade. */
  durationMs: z.number().int().min(0),
  /** Time from question to reveal. */
  revealMs: z.number().int().min(0),
  /** 1-based position in the session. */
  position: z.number().int().min(1),
  panelsOpened: z.array(z.string()),
  /** The card's state before this review (`new` for a first review). */
  previousState: z.enum(['new', 'learning', 'review', 'relearning']),
  /**
   * The device's offset from UTC when graded, in minutes (Paris in winter: 60): which study day
   * the review falls in. An offset, not a zone name, so the schedule never depends on a device's
   * time-zone data.
   */
  utcOffset: z
    .number()
    .int()
    .min(-18 * 60)
    .max(18 * 60),
})
export type ReviewData = z.infer<typeof reviewData>

/** Reviews recorded before they carried an offset count study days in UTC. */
const withOffset = (review: object) => ({ utcOffset: 0, ...review })

/**
 * A grade. Append-only facts: reviews never conflict, and a card's scheduling is the replay of
 * its reviews. Entity is the card.
 */
export const ReviewRecorded = defineEvent({
  type: 'ReviewRecorded',
  version: 2,
  entity: 'card',
  schema: reviewData,
  upcasters: { 1: (data) => withOffset(data as object) },
})

/** Undo of a grade. Carries the review so it can be re-recorded. */
export const ReviewUndone = defineEvent({
  type: 'ReviewUndone',
  version: 2,
  entity: 'card',
  schema: z.object({ review: reviewData }),
  upcasters: {
    1: (data) => ({
      ...(data as object),
      review: withOffset((data as { review: object }).review),
    }),
  },
})

/** Something the learner did on a card mid-session (feeds session analysis). Entity is the card. */
export const ReviewInteractionRecorded = defineEvent({
  type: 'ReviewInteractionRecorded',
  entity: 'card',
  schema: z.object({
    interactionId: z.string().min(1),
    sessionId: z.string().min(1),
    type: z.enum(interactionTypes),
    at: z.number(),
  }),
})

// Device-local session state (L): which cards a session holds and whether the answer is showing.
export const SessionStarted = defineEvent({
  type: 'SessionStarted',
  entity: 'session',
  schema: z.object({ scope: reviewScope, queue: z.array(z.string()), startedAt: z.number() }),
})
export const SessionRevealed = defineEvent({
  type: 'SessionRevealed',
  entity: 'session',
  schema: z.object({
    cardId: z.string().min(1),
    position: z.number().int().min(1),
    at: z.number(),
  }),
})
export const SessionEnded = defineEvent({
  type: 'SessionEnded',
  entity: 'session',
  schema: z.object({ at: z.number() }),
})
