import { DAY_MS } from '../domain/time.ts'
import type { ScheduleChange } from '../schemas/review.ts'

export const ratings = ['again', 'hard', 'good', 'easy'] as const
export type ReviewRating = (typeof ratings)[number]

export type CardState = 'new' | 'learning' | 'review' | 'relearning'

export interface SchedulingState {
  state: CardState
  due: number
  /** Days; 0 for learning steps. */
  interval: number
  reps: number
  lapses: number
  lastReview: number | null
  stability: number | null
  difficulty: number | null
  ease: number | null
  step: number
}

export interface SchedulerParams {
  kind: 'fsrs' | 'sm2'
  desiredRetention: number
  /** Days. */
  maxInterval: number
  learningSteps: readonly string[]
  relearningSteps: readonly string[]
  weights: readonly number[] | null
  dayStart: string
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

export interface ScheduledReview {
  id: string
  rating: ReviewRating
  at: number
  hlc: string
  index: number
  /** Minutes ahead of UTC when given. */
  utcOffset: number
  scheduled: boolean
}

export type ScheduledChange = { id: string; hlc: string; index: number } & DistributiveOmit<
  ScheduleChange,
  'changeId'
>
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export interface Scheduler {
  next(
    state: SchedulingState | null,
    rating: ReviewRating,
    at: number,
    utcOffset: number,
  ): SchedulingState
  scheduleAsReview(
    state: SchedulingState | null,
    due: number,
    interval: number,
    at: number,
  ): SchedulingState
  retrievability(state: SchedulingState | null, at: number): number
}

export { DAY_MS }

// As Anki takes it: last reviewed its interval before it's due, never after `at`.
export const lastReviewOf = (due: number, interval: number, at: number) =>
  Math.min(due - interval * DAY_MS, at)
const STEP_MS = { m: 60 * 1000, h: 60 * 60 * 1000, d: DAY_MS } as const

export function stepMs(step: string): number {
  const match = /^(\d+)([mhd])$/.exec(step)
  return match ? Number(match[1]) * STEP_MS[match[2] as keyof typeof STEP_MS] : STEP_MS.m
}
