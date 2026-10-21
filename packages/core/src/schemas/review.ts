import { z } from 'zod'
import { flagColors } from '../domain/notes.ts'
import { ratings } from '../scheduling/types.ts'

// Topic and search scopes are for custom sessions only: daily limits are per deck.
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

export const customPreset = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('due') }),
  z.object({ kind: z.literal('forgotten'), days }),
  z.object({ kind: z.literal('ahead'), days }),
  z.object({ kind: z.literal('previewNew'), days }),
  z.object({ kind: z.literal('flag'), flag: z.enum(flagColors) }),
])
export type CustomPreset = z.infer<typeof customPreset>

export const customStudy = z.object({ preset: customPreset, reschedule: z.boolean() })
export type CustomStudy = z.infer<typeof customStudy>

export const interactionTypes = ['panelOpened', 'explainAsked', 'materialOpened', 'edited'] as const

export const reviewData = z.object({
  reviewId: z.string().min(1),
  sessionId: z.string().min(1),
  rating: z.enum(ratings),
  /** Ms. Reviews are ordered by `hlc` then `index`, not by this. */
  at: z.number(),
  durationMs: z.number().int().min(0),
  revealMs: z.number().int().min(0),
  position: z.number().int().min(1),
  panelsOpened: z.array(z.string()),
  previousState: z.enum(['new', 'learning', 'review', 'relearning']),
  // Minutes ahead of UTC: an offset, not a zone, so schedules never depend on time-zone data.
  utcOffset: z
    .number()
    .int()
    .min(-18 * 60)
    .max(18 * 60),
  scheduled: z.boolean(),
  importId: z.string().min(1).optional(),
})
export type ReviewData = z.infer<typeof reviewData>

export type ReviewKind = ReviewData['previousState'] | 'cram'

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
  importId: z.string().min(1).optional(),
})
const dueChange = z.object({
  changeId: z.string().min(1),
  kind: z.literal('due'),
  at: z.number(),
  due: z.number(),
  // A retry asking for the same day is the same change, though the zone or day start moved `due`.
  day: z.iso.date().optional(),
  days: z.number().int().min(0),
  interval: z.number().int().min(1).nullable(),
  importId: z.string().min(1).optional(),
})

export const scheduleChange = z.discriminatedUnion('kind', [forgetChange, dueChange])
export type ScheduleChange = z.infer<typeof scheduleChange>
