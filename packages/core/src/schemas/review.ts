import { z } from 'zod'
import { flagColors } from '../domain/notes.ts'
import { ratings } from '../scheduling/types.ts'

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
  /** When the grade was given (ms); a review row's `hlc`, then `index`, order reviews. */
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

/**
 * A review's kind: the replay's (`derived`, the `reviewKinds` rows read for these reviews) where
 * it has one, else what the row says (the grading device's view, or an import's).
 */
export const reviewKind = (
  review: Pick<ReviewData, 'previousState' | 'scheduled'> & { id?: string },
  derived?: ReadonlyMap<string, ReviewKind>,
): ReviewKind => {
  if (!review.scheduled) return 'cram'
  return (review.id === undefined ? undefined : derived?.get(review.id)) ?? review.previousState
}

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
