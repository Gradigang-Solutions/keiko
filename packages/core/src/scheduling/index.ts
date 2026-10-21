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

/**
 * By HLC; within one run (one HLC: an import, an accepted proposal), by position in the run, the
 * same on every device; then id, for a total order.
 */
export function byReplayOrder(a: Ordered, b: Ordered): number {
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1
  if (a.index !== b.index) return a.index - b.index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * The interval a due-date change `days` ahead gives a card: the one it names (Anki's `!`), else a
 * review card keeps its own and others take `days`. Never less than a day (a relearning card's is
 * 0 under FSRS).
 */
export function intervalAfterDueChange(
  state: SchedulingState | null,
  days: number,
  interval: number | null,
): number {
  if (interval !== null) return interval
  const kept = state?.state === 'review' || state?.state === 'relearning' ? state.interval : 0
  return kept >= 1 ? kept : Math.max(days, 1)
}

/**
 * Whether a review or schedule change counts for a card: made after the card was created, in a
 * later run or later in its creating run (an import writes a card and its history in one run). A
 * card made again starts new; a restored one (undo of a delete) keeps its creation, so its history
 * counts again. The card's position comes from the run's counter that also numbers
 * events (`meta.index`), and is taken before its `CardCreated`.
 */
export function sinceCreation(
  card: { createdHlc: string; createdPosition: number },
  entry: { hlc: string; index: number },
): boolean {
  return (
    entry.hlc > card.createdHlc ||
    (entry.hlc === card.createdHlc && entry.index > card.createdPosition)
  )
}

/**
 * A card's scheduling state is a projection of its reviews: replay them, with its schedule
 * changes (forget, set due date), in order through the scheduler. Changing the scheduler or its
 * parameters is a recomputation, not a migration. Returns null for a card that was never
 * reviewed (or was forgotten since). Reviews that don't reschedule are skipped.
 */
export function replayReviews<R extends ScheduledReview>(
  scheduler: Scheduler,
  reviews: readonly R[],
  changes: readonly ScheduledChange[] = [],
  /**
   * Called after each review rescheduled the card, with the state it left (an export's log) and
   * the state it found (null: new), which says how it counts (`reviewKinds`).
   */
  onReview?: (review: R, state: SchedulingState, before: SchedulingState | null) => void,
): SchedulingState | null {
  const entries: (ScheduledReview | ScheduledChange)[] = [
    ...reviews.filter((review) => review.scheduled),
    ...changes,
  ].toSorted(byReplayOrder)
  let state: SchedulingState | null = null
  let previous = -Infinity
  for (const entry of entries) {
    // Entries replay in HLC order, but each is dated by its own device's clock: with skewed
    // clocks a later review can be dated earlier. Time never runs backwards for the scheduler.
    previous = Math.max(previous, entry.at)
    if ('rating' in entry) {
      const before = state
      state = scheduler.next(state, entry.rating, previous, entry.utcOffset)
      onReview?.(entry as R, state, before)
    } else if (entry.kind === 'forget') {
      state = null
    } else {
      // A review card from then on, at its new due date; its memory state as it was.
      const interval = intervalAfterDueChange(state, entry.days, entry.interval)
      state = scheduler.scheduleAsReview(state, entry.due, interval, previous)
    }
  }
  return state
}

/**
 * When a card is next due, with a cram's hold (`crammedUntil`): the schedules projection stores
 * it, and the study view reads it the same way.
 */
export const dueWithHold = (due: number, heldUntil: number | null): number =>
  Math.max(due, heldUntil ?? -Infinity)

/**
 * Until when a learning card is held back after a cram, its last answer (in replay order) not
 * rescheduling it: it's still due, or nearly, and would come straight back. Answered once its step
 * was due, it's done for that study day, as Anki's preview cards leave once answered; answered
 * before (learning ahead), it comes back at its step, not sooner. Null when nothing holds it.
 */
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
