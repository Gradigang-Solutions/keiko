import { createFsrsScheduler } from './fsrs.ts'
import { createSm2Scheduler } from './sm2.ts'
import type { ScheduledReview, Scheduler, SchedulerParams, SchedulingState } from './types.ts'

export * from './types.ts'

export function createScheduler(params: SchedulerParams): Scheduler {
  return params.kind === 'fsrs' ? createFsrsScheduler(params) : createSm2Scheduler(params)
}

/**
 * A card's scheduling state is a projection of its reviews: replay them in HLC order through the
 * scheduler. Changing the scheduler or its parameters is a recomputation, not a migration.
 * Returns null for a card that was never reviewed.
 */
export function replayReviews(
  scheduler: Scheduler,
  reviews: readonly ScheduledReview[],
): SchedulingState | null {
  let state: SchedulingState | null = null
  for (const review of reviews.toSorted((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))) {
    state = scheduler.next(state, review.rating, review.at)
  }
  return state
}
