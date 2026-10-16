import { DAY_MS } from '../domain/time.ts'
import type { ScheduleChange } from '../schemas/review.ts'

export const ratings = ['again', 'hard', 'good', 'easy'] as const
export type ReviewRating = (typeof ratings)[number]

export type CardState = 'new' | 'learning' | 'review' | 'relearning'

/** Scheduling state of a card after its reviews. Times are ms since the epoch. */
export interface SchedulingState {
  state: CardState
  due: number
  /** Days until due when last scheduled (0 for learning steps). */
  interval: number
  reps: number
  lapses: number
  lastReview: number | null
  /** FSRS memory state; null under SM-2. */
  stability: number | null
  difficulty: number | null
  /** SM-2 ease factor; null under FSRS. */
  ease: number | null
  /** Position in the learning or relearning steps. */
  step: number
}

export interface SchedulerParams {
  kind: 'fsrs' | 'sm2'
  /** FSRS target probability of recall (0.70–0.99). */
  desiredRetention: number
  /** Days. */
  maxInterval: number
  /** e.g. `['1m', '10m']`. */
  learningSteps: readonly string[]
  /** Steps after a lapse, e.g. `['10m']`. */
  relearningSteps: readonly string[]
  /** FSRS parameters; null for the defaults. */
  weights: readonly number[] | null
  /** When study days start (`HH:MM`): FSRS counts the days between reviews in study days. */
  dayStart: string
  /** Anki's SM-2 settings (used by SM-2 only). */
  sm2: {
    startingEase: number
    easyBonus: number
    hardMultiplier: number
    intervalModifier: number
    lapseMultiplier: number
    minimumLapseInterval: number
    graduatingInterval: number
    easyInterval: number
  }
}

/** A review as the scheduler sees it. */
export interface ScheduledReview {
  /** Breaks ties after HLC and position in the run. */
  id: string
  rating: ReviewRating
  at: number
  /** HLC timestamp: the total order reviews replay in, across devices. */
  hlc: string
  /** Position in its run: orders what one run did (an import), as the run shares its HLC. */
  index: number
  /** The device's offset from UTC when it was given, in minutes: its study day. */
  utcOffset: number
  /** False: an answer that doesn't reschedule (skipped by the replay). */
  scheduled: boolean
}

/** A forget or due-date change, replayed among the reviews (see `ScheduleChange`). */
export type ScheduledChange = { id: string; hlc: string; index: number } & DistributiveOmit<
  ScheduleChange,
  'changeId'
>
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export interface Scheduler {
  /**
   * State after reviewing at `at` (`utcOffset` minutes ahead of UTC there) with `rating`;
   * `state` null for a new card.
   */
  next(
    state: SchedulingState | null,
    rating: ReviewRating,
    at: number,
    utcOffset: number,
  ): SchedulingState
  /**
   * A review card due at `due` with `interval` days, as Anki's Set due date makes one from any
   * card: its memory state kept, or (a new card) made from the interval and starting ease.
   */
  scheduleAsReview(
    state: SchedulingState | null,
    due: number,
    interval: number,
    at: number,
  ): SchedulingState
  /** Probability of recall at `at` (1 for new cards: nothing to forget yet). */
  retrievability(state: SchedulingState | null, at: number): number
}

export { DAY_MS }

/**
 * A review card that was never reviewed was, as Anki takes it, last reviewed its interval before
 * it's due; never after `at`, when it was made one (an interval shorter than the wait).
 */
export const lastReviewOf = (due: number, interval: number, at: number) =>
  Math.min(due - interval * DAY_MS, at)
const STEP_MS = { m: 60 * 1000, h: 60 * 60 * 1000, d: DAY_MS } as const

/** `10m` → 600 000. Invalid steps count as one minute. */
export function stepMs(step: string): number {
  const match = /^(\d+)([mhd])$/.exec(step)
  return match ? Number(match[1]) * STEP_MS[match[2] as keyof typeof STEP_MS] : STEP_MS.m
}
