import {
  Rating,
  State,
  fsrs,
  migrateParameters,
  type Card,
  type Grade,
  type StepUnit,
} from 'ts-fsrs'
import { studyDayShift } from '../domain/time.ts'
import { lastReviewOf } from './types.ts'
import type {
  CardState,
  ReviewRating,
  Scheduler,
  SchedulerParams,
  SchedulingState,
} from './types.ts'

// ts-fsrs adds these to `Date.prototype` on import; hide them from `for…in`.
for (const name of ['scheduler', 'diff', 'format', 'dueFormat']) {
  if (Object.hasOwn(Date.prototype, name)) {
    // oxlint-disable-next-line no-extend-native -- adds nothing: hides what ts-fsrs added
    Object.defineProperty(Date.prototype, name, { enumerable: false })
  }
}

const toRating: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
}

const fromState: Record<State, CardState> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
}

const toState: Record<CardState, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
}

/**
 * The recall SM-2 intervals are taken to aim for, as Anki's default historical retention. At 90%
 * a card's stability is its interval, whatever the weights.
 */
const SM2_RETENTION = 0.9

/** `shift` moves every time so that ts-fsrs, which counts days in UTC dates, counts study days. */
function toCard(state: SchedulingState | null, at: number, shift: number): Card {
  if (!state) {
    return {
      due: new Date(at + shift),
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0,
      state: State.New,
    }
  }
  return {
    due: new Date(state.due + shift),
    stability: state.stability ?? 0,
    difficulty: state.difficulty ?? 0,
    elapsed_days: 0,
    scheduled_days: state.interval,
    learning_steps: state.step,
    reps: state.reps,
    lapses: state.lapses,
    state: toState[state.state],
    ...(state.lastReview === null ? {} : { last_review: new Date(state.lastReview + shift) }),
  }
}

function fromCard(card: Card, shift: number): SchedulingState {
  return {
    state: fromState[card.state],
    due: card.due.getTime() - shift,
    interval: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ? card.last_review.getTime() - shift : null,
    stability: card.stability,
    difficulty: card.difficulty,
    ease: null,
    step: card.learning_steps,
  }
}

/** FSRS through `ts-fsrs`, without fuzz so the same reviews always give the same state. */
export function createFsrsScheduler(params: SchedulerParams): Scheduler {
  const algorithm = fsrs({
    request_retention: params.desiredRetention,
    maximum_interval: params.maxInterval,
    enable_fuzz: false,
    enable_short_term: true,
    learning_steps: params.learningSteps as StepUnit[],
    relearning_steps: params.relearningSteps as StepUnit[],
    ...(params.weights ? { w: params.weights } : {}),
  })
  const w = algorithm.parameters.w
  return {
    scheduleAsReview(state, due, interval, at) {
      // A memory state for a card without one, as Anki makes it (fsrs-rs `memory_state_from_sm2`):
      // stability that reaches the SM-2 retention at the interval, which at Anki's default of 90%
      // (FSRS's own definition of stability) is the interval; difficulty from the starting ease.
      let stability = state?.stability ?? 0
      let difficulty = state?.difficulty ?? 0
      if (stability <= 0) {
        stability = Math.max(interval, 0.0001)
        const fromEase =
          11 -
          (params.sm2.startingEase - 1) /
            (Math.exp(w[8]!) * stability ** -w[9]! * Math.expm1((1 - SM2_RETENTION) * w[10]!))
        difficulty = Math.min(10, Math.max(1, fromEase))
      }
      return {
        state: 'review',
        due,
        interval,
        reps: state?.reps ?? 0,
        lapses: state?.lapses ?? 0,
        lastReview: state?.lastReview ?? lastReviewOf(due, interval, at),
        stability,
        difficulty,
        ease: null,
        step: 0,
      }
    },
    next(state, rating, at, utcOffset) {
      // A learning step that crosses midnight UTC is still the same study day. The previous
      // review is shifted by this review's offset too: after a DST change or a trip, one made
      // within an hour of the day start can count a day more or less.
      const shift = studyDayShift(utcOffset, params.dayStart)
      const { card } = algorithm.next(
        toCard(state, at, shift),
        new Date(at + shift),
        toRating[rating],
      )
      return fromCard(card, shift)
    },
    retrievability(state, at) {
      if (!state || state.state === 'new') return 1
      // Elapsed time here is a duration, not a count of dates: no shift needed.
      return algorithm.get_retrievability(toCard(state, at, 0), new Date(at), false)
    },
  }
}

/**
 * FSRS-6 weights (21 numbers) from FSRS-4.5 (17) or FSRS-5 (19) ones, converted by ts-fsrs once
 * when saved (it would otherwise convert them, and log, each time a scheduler is made).
 */
export function currentFsrsWeights(weights: readonly number[]): number[] {
  return weights.length === 21 ? [...weights] : migrateParameters([...weights])
}
