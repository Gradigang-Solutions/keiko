import { Rating, State, fsrs, type Card, type Grade, type StepUnit } from 'ts-fsrs'
import type {
  CardState,
  ReviewRating,
  Scheduler,
  SchedulerParams,
  SchedulingState,
} from './types.ts'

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

function toCard(state: SchedulingState | null, at: number): Card {
  if (!state) {
    return {
      due: new Date(at),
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
    due: new Date(state.due),
    stability: state.stability ?? 0,
    difficulty: state.difficulty ?? 0,
    elapsed_days: 0,
    scheduled_days: state.interval,
    learning_steps: state.step,
    reps: state.reps,
    lapses: state.lapses,
    state: toState[state.state],
    ...(state.lastReview === null ? {} : { last_review: new Date(state.lastReview) }),
  }
}

function fromCard(card: Card): SchedulingState {
  return {
    state: fromState[card.state],
    due: card.due.getTime(),
    interval: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ? card.last_review.getTime() : null,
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
  return {
    next(state, rating, at) {
      return fromCard(algorithm.next(toCard(state, at), new Date(at), toRating[rating]).card)
    },
    retrievability(state, at) {
      if (!state || state.state === 'new') return 1
      return algorithm.get_retrievability(toCard(state, at), new Date(at), false)
    },
  }
}
