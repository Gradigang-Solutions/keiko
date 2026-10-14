import { z } from 'zod'
import { flagColors } from '../domain/notes.ts'
import { ratings } from '../scheduling/types.ts'
import { defineEvent } from './define.ts'

/**
 * What a session studies: every deck, a deck (with its subdecks unless told otherwise), a topic
 * (with the topics nested under it) or the cards a Browse search finds. Topic and search scopes
 * are for custom sessions only: daily limits are per deck.
 */
export const reviewScope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({
    kind: z.literal('deck'),
    deckId: z.string().min(1),
    includeSubdecks: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('topic'), topicId: z.string().min(1) }),
  z.object({ kind: z.literal('search'), query: z.string().trim().min(1) }),
])
export type ReviewScope = z.infer<typeof reviewScope>

const days = z.number().int().min(1).max(365)

/**
 * Which cards a custom session takes from its scope (Anki's Custom Study): those due today, those
 * forgotten (answered Again) in the last `days` study days, reviews due within the next `days`
 * study days (reviewing ahead), new cards added in the last `days` study days, or those with a flag.
 */
export const customPreset = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('due') }),
  z.object({ kind: z.literal('forgotten'), days }),
  z.object({ kind: z.literal('ahead'), days }),
  z.object({ kind: z.literal('previewNew'), days }),
  z.object({ kind: z.literal('flag'), flag: z.enum(flagColors) }),
])
export type CustomPreset = z.infer<typeof customPreset>

/**
 * A custom session: a preset over its scope, and whether its answers count toward the schedule.
 * Off, it's a preview: answers count in stats and history but don't reschedule.
 */
export const customStudy = z.object({ preset: customPreset, reschedule: z.boolean() })
export type CustomStudy = z.infer<typeof customStudy>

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
  /**
   * Whether it reschedules the card. False for an answer that only counts in stats and history
   * (Anki's cramming in a filtered deck that doesn't reschedule; a later cram or preview mode).
   */
  scheduled: z.boolean(),
  /** The import that brought it; absent for answers given in Keiko. */
  importId: z.string().min(1).optional(),
})
export type ReviewData = z.infer<typeof reviewData>

/**
 * How a review counts in daily limits and stats: by the card's state before it, or `cram` for one
 * that didn't reschedule (as Anki's filtered-deck entries): it counts as a review, but not
 * against limits, as learned, or in retention.
 */
export type ReviewKind = ReviewData['previousState'] | 'cram'
export const reviewKind = (review: Pick<ReviewData, 'previousState' | 'scheduled'>): ReviewKind =>
  review.scheduled ? review.previousState : 'cram'

/**
 * Reviews recorded before they carried an offset count study days in UTC; all rescheduled. Kept
 * as the store contract's example of upcasting (no such data was released).
 */
const withOffset = (review: object) => ({ utcOffset: 0, scheduled: true, ...review })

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
  schema: z.object({
    scope: reviewScope,
    queue: z.array(z.string()),
    startedAt: z.number(),
    /** A custom session's preset and reschedule switch; absent for today's queue. */
    custom: customStudy.optional(),
  }),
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

const forgetChange = z.object({
  changeId: z.string().min(1),
  kind: z.literal('forget'),
  at: z.number(),
  /** The import that brought it; absent for changes made in Keiko. */
  importId: z.string().min(1).optional(),
})
const dueChange = z.object({
  changeId: z.string().min(1),
  kind: z.literal('due'),
  at: z.number(),
  /** When it's due (ms). */
  due: z.number(),
  /**
   * The study day asked for (`YYYY-MM-DD`): a retry is the same change when it asks for the same
   * day, though the time zone or day start moved `due`. Absent in changes made before it.
   */
  day: z.iso.date().optional(),
  /** Study days from the day it was made (0: that day). */
  days: z.number().int().min(0),
  /** The interval it takes, in days; null: a review card keeps its own, others take `days`. */
  interval: z.number().int().min(1).nullable(),
  importId: z.string().min(1).optional(),
})

/**
 * A change to a card's schedule that isn't an answer (Anki's "Forget" and "Set due date"): the
 * schedule replays it among the card's reviews. `forget` puts the card back to new; `due` makes it
 * a review card due then, its memory state kept.
 */
export const scheduleChange = z.discriminatedUnion('kind', [forgetChange, dueChange])
export type ScheduleChange = z.infer<typeof scheduleChange>

export const ScheduleChanged = defineEvent({
  type: 'ScheduleChanged',
  entity: 'card',
  schema: z.object({ change: scheduleChange }),
})
/** Undo of a schedule change. Carries the change so it can be made again. */
export const ScheduleChangeUndone = defineEvent({
  type: 'ScheduleChangeUndone',
  entity: 'card',
  schema: z.object({ change: scheduleChange }),
})
