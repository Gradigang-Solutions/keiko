import { studyDayShift } from '../domain/time.ts'
import {
  DAY_MS,
  lastReviewOf,
  stepMs,
  type ReviewRating,
  type Scheduler,
  type SchedulerParams,
  type SchedulingState,
} from './types.ts'

const MIN_EASE = 1.3

/**
 * Anki-style SM-2, with Anki's settings (`params.sm2`). New and lapsed cards walk the learning
 * steps; review intervals grow by the ease factor, which grades adjust.
 */
export function createSm2Scheduler(params: SchedulerParams): Scheduler {
  const sm2 = params.sm2
  const steps = params.learningSteps.length > 0 ? params.learningSteps.map(stepMs) : [stepMs('1m')]
  const relearn =
    params.relearningSteps.length > 0 ? params.relearningSteps.map(stepMs) : steps.slice(-1)
  const clampDays = (days: number) => Math.min(params.maxInterval, Math.max(1, Math.round(days)))

  function review(state: SchedulingState, days: number, ease: number, at: number): SchedulingState {
    const interval = clampDays(days)
    return {
      ...state,
      state: 'review',
      interval,
      due: at + interval * DAY_MS,
      ease,
      step: 0,
      reps: state.reps + 1,
      lastReview: at,
    }
  }

  /**
   * A review before its due day, as Anki computes it (`passing_early_review_intervals`): from the
   * days that have passed, never below the interval for Good and Easy (half Hard's stretch for
   * Hard), the easy bonus halved. Anki only meets one in a filtered deck; a replay meets one
   * whenever the history's intervals were fuzzed, and this brings the schedule back in step.
   */
  function early(
    state: SchedulingState,
    rating: 'hard' | 'good' | 'easy',
    interval: number,
    elapsedDays: number,
    ease: number,
    at: number,
  ): SchedulingState {
    const modifier = sm2.intervalModifier
    switch (rating) {
      case 'hard':
        return review(
          state,
          Math.max(elapsedDays * sm2.hardMultiplier, (interval * sm2.hardMultiplier) / 2) *
            modifier,
          Math.max(MIN_EASE, ease - 0.15),
          at,
        )
      case 'good':
        return review(state, Math.max(elapsedDays * ease, interval) * modifier, ease, at)
      case 'easy': {
        const bonus = sm2.easyBonus - (sm2.easyBonus - 1) / 2
        return review(
          state,
          Math.max(elapsedDays * ease, interval) * bonus * modifier,
          ease + 0.15,
          at,
        )
      }
    }
  }

  function inSteps(state: SchedulingState, rating: ReviewRating, at: number): SchedulingState {
    const relearning = state.state === 'relearning'
    const stepList = relearning ? relearn : steps
    const ease = state.ease ?? sm2.startingEase
    const graduate = (days: number) => review(state, days, ease, at)
    const stay = (step: number, delay: number): SchedulingState => ({
      ...state,
      step,
      interval: 0,
      due: at + delay,
      reps: state.reps + 1,
      lastReview: at,
      ease,
    })
    switch (rating) {
      case 'again':
        return stay(0, stepList[0]!)
      case 'hard': {
        // As Anki: on the first step, halfway to the next one (or 1.5 times it when it's the
        // only one); on a later step, that step again.
        const current = stepList[state.step] ?? stepList[0]!
        if (state.step > 0) return stay(state.step, current)
        const next = stepList[1] ?? current * 1.5
        return stay(state.step, Math.round((current + next) / 2))
      }
      case 'good': {
        const step = state.step + 1
        if (step < stepList.length) return stay(step, stepList[step]!)
        // Relearning graduates to the interval its lapse left it.
        return graduate(relearning ? Math.max(1, state.interval) : sm2.graduatingInterval)
      }
      case 'easy':
        return graduate(relearning ? Math.max(1, state.interval) + 1 : sm2.easyInterval)
    }
  }

  return {
    scheduleAsReview(state, due, interval, at) {
      return {
        state: 'review',
        due,
        interval,
        reps: state?.reps ?? 0,
        lapses: state?.lapses ?? 0,
        lastReview: state?.lastReview ?? lastReviewOf(due, interval, at),
        stability: null,
        difficulty: null,
        ease: state?.ease ?? sm2.startingEase,
        step: 0,
      }
    },
    next(previous, rating, at, utcOffset) {
      const state: SchedulingState = previous ?? {
        state: 'learning',
        due: at,
        interval: 0,
        reps: 0,
        lapses: 0,
        lastReview: null,
        stability: null,
        difficulty: null,
        ease: sm2.startingEase,
        step: 0,
      }
      if (state.state !== 'review')
        return inSteps(
          { ...state, state: state.state === 'new' ? 'learning' : state.state },
          rating,
          at,
        )

      const ease = state.ease ?? sm2.startingEase
      const interval = Math.max(1, state.interval)
      // As Anki: whole study days since the last review, against the interval it set. The last
      // review is shifted by this review's offset too, as FSRS does.
      const shift = studyDayShift(utcOffset, params.dayStart)
      const dayOf = (ms: number) => Math.floor((ms + shift) / DAY_MS)
      const elapsedDays = state.lastReview === null ? interval : dayOf(at) - dayOf(state.lastReview)
      const modifier = sm2.intervalModifier
      if (rating !== 'again' && elapsedDays < interval) {
        return early(state, rating, interval, Math.max(0, elapsedDays), ease, at)
      }
      const overdueDays = elapsedDays - interval
      // As Anki: each better grade waits at least a day longer than the one below it, except
      // that a hard multiplier of 1 or less lets Hard stay at (or under) the interval, and Good
      // is then only held above the interval.
      const hardStretches = sm2.hardMultiplier > 1
      const hardDays = clampDays(
        Math.max(hardStretches ? interval + 1 : 1, interval * sm2.hardMultiplier * modifier),
      )
      const goodDays = clampDays(
        Math.max(
          hardStretches ? hardDays + 1 : interval + 1,
          (interval + overdueDays / 2) * ease * modifier,
        ),
      )
      const easyDays = clampDays(
        Math.max(goodDays + 1, (interval + overdueDays) * ease * sm2.easyBonus * modifier),
      )
      // After a lapse: a share of the old interval, at least the minimum.
      const lapseDays = clampDays(
        Math.max(sm2.minimumLapseInterval, interval * sm2.lapseMultiplier),
      )
      switch (rating) {
        case 'again':
          return {
            ...state,
            state: 'relearning',
            lapses: state.lapses + 1,
            ease: Math.max(MIN_EASE, ease - 0.2),
            interval: lapseDays,
            step: 0,
            due: at + relearn[0]!,
            reps: state.reps + 1,
            lastReview: at,
          }
        case 'hard':
          return review(state, hardDays, Math.max(MIN_EASE, ease - 0.15), at)
        case 'good':
          return review(state, goodDays, ease, at)
        case 'easy':
          return review(state, easyDays, ease + 0.15, at)
      }
    },
    retrievability(state, at) {
      if (!state || state.state === 'new' || state.lastReview === null) return 1
      if (state.state !== 'review') return 0.9
      const elapsedDays = Math.max(0, (at - state.lastReview) / DAY_MS)
      // Calibrated so recall is 90% when the card falls due.
      return Math.exp((Math.log(0.9) * elapsedDays) / Math.max(1, state.interval))
    },
  }
}
