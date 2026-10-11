import { createFsrsScheduler } from './fsrs.ts'
import { createSm2Scheduler } from './sm2.ts'
import type {
  ScheduledChange,
  ScheduledReview,
  Scheduler,
  SchedulerParams,
  SchedulingState,
} from './types.ts'

export * from './types.ts'
export { currentFsrsWeights } from './fsrs.ts'

export function createScheduler(params: SchedulerParams): Scheduler {
  return params.kind === 'fsrs' ? createFsrsScheduler(params) : createSm2Scheduler(params)
}

/** By HLC; within one run (one HLC, an import), by time, then id: a total order. */
function byReplayOrder(
  a: { hlc: string; at: number; id: string },
  b: { hlc: string; at: number; id: string },
) {
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1
  if (a.at !== b.at) return a.at - b.at
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * A card's scheduling state is a projection of its reviews: replay them, with its schedule
 * changes (forget, set due date), in order through the scheduler. Changing the scheduler or its
 * parameters is a recomputation, not a migration. Returns null for a card that was never
 * reviewed (or was forgotten since). Reviews that don't reschedule are skipped.
 */
export function replayReviews(
  scheduler: Scheduler,
  reviews: readonly ScheduledReview[],
  changes: readonly ScheduledChange[] = [],
): SchedulingState | null {
  type Entry = ({ kind: 'review' } & ScheduledReview) | ScheduledChange
  const entries: Entry[] = [
    ...reviews
      .filter((review) => review.scheduled)
      .map((review) => ({ ...review, kind: 'review' as const })),
    ...changes,
  ].toSorted(byReplayOrder)
  let state: SchedulingState | null = null
  let previous = -Infinity
  for (const entry of entries) {
    // Entries replay in HLC order, but each is dated by its own device's clock: with skewed
    // clocks a later review can be dated earlier. Time never runs backwards for the scheduler.
    previous = Math.max(previous, entry.at)
    if (entry.kind === 'review') {
      state = scheduler.next(state, entry.rating, previous, entry.utcOffset)
    } else if (entry.kind === 'forget') {
      state = null
    } else {
      // A review card from then on, at its new due date; its memory state as it was. A review
      // card keeps its interval unless told otherwise (Anki's `!`); a relearning card's is 0
      // under FSRS, and a review card's is never less than a day.
      const kept = state?.state === 'review' || state?.state === 'relearning' ? state.interval : 0
      const interval = !entry.setInterval && kept >= 1 ? kept : Math.max(entry.days, 1)
      state = scheduler.scheduleAsReview(state, entry.due, interval)
    }
  }
  return state
}
