import { nextStudyDayStartAt } from '../domain/time.ts'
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

type Ordered = { hlc: string; index: number; id: string }

export function byReplayOrder(a: Ordered, b: Ordered): number {
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1
  if (a.index !== b.index) return a.index - b.index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

// Never less than a day: a relearning card's interval is 0 under FSRS.
export function intervalAfterDueChange(
  state: SchedulingState | null,
  days: number,
  interval: number | null,
): number {
  if (interval !== null) return interval
  const kept = state?.state === 'review' || state?.state === 'relearning' ? state.interval : 0
  return kept >= 1 ? kept : Math.max(days, 1)
}

// A card made again starts new; a restored one keeps its creation, so its history counts again.
export function sinceCreation(
  card: { createdHlc: string; createdPosition: number },
  entry: { hlc: string; index: number },
): boolean {
  return (
    entry.hlc > card.createdHlc ||
    (entry.hlc === card.createdHlc && entry.index > card.createdPosition)
  )
}

export function replayReviews<R extends ScheduledReview>(
  scheduler: Scheduler,
  reviews: readonly R[],
  changes: readonly ScheduledChange[] = [],
  onReview?: (review: R, state: SchedulingState, before: SchedulingState | null) => void,
): SchedulingState | null {
  const entries: (ScheduledReview | ScheduledChange)[] = [
    ...reviews.filter((review) => review.scheduled),
    ...changes,
  ].toSorted(byReplayOrder)
  let state: SchedulingState | null = null
  let previous = -Infinity
  for (const entry of entries) {
    // Each entry is dated by its own device's clock: with skew a later review can be dated
    // earlier. Time never runs backwards for the scheduler.
    previous = Math.max(previous, entry.at)
    if ('rating' in entry) {
      const before = state
      state = scheduler.next(state, entry.rating, previous, entry.utcOffset)
      onReview?.(entry as R, state, before)
    } else if (entry.kind === 'forget') {
      state = null
    } else {
      const interval = intervalAfterDueChange(state, entry.days, entry.interval)
      state = scheduler.scheduleAsReview(state, entry.due, interval, previous)
    }
  }
  return state
}

export const dueWithHold = (due: number, heldUntil: number | null): number =>
  Math.max(due, heldUntil ?? -Infinity)

// As Anki's preview cards: answered once its step was due, it's done for the day; answered
// ahead, it comes back at its step.
export function crammedUntil(
  state: SchedulingState | null,
  reviews: readonly ScheduledReview[],
  changes: readonly ScheduledChange[],
  dayStart: string,
): number | null {
  if (state?.state !== 'learning' && state?.state !== 'relearning') return null
  let last: ScheduledReview | ScheduledChange | null = null
  for (const entry of [...reviews, ...changes]) {
    if (!last || byReplayOrder(last, entry) < 0) last = entry
  }
  if (!last || !('rating' in last) || last.scheduled) return null
  return last.at < state.due ? state.due : nextStudyDayStartAt(last.at, last.utcOffset, dayStart)
}
