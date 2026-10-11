import { createFsrsScheduler } from './fsrs.ts'
import { createSm2Scheduler } from './sm2.ts'
import type { ScheduledReview, Scheduler, SchedulerParams, SchedulingState } from './types.ts'

export * from './types.ts'
export { currentFsrsWeights } from './fsrs.ts'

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
  let previous = -Infinity
  for (const review of reviews.toSorted((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))) {
    // Reviews replay in HLC order, but each is dated by its own device's clock: with skewed
    // clocks a later review can be dated earlier. Time never runs backwards for the scheduler.
    previous = Math.max(previous, review.at)
    state = scheduler.next(state, review.rating, previous, review.utcOffset)
  }
  return state
}
