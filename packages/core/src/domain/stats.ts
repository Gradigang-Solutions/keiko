import type { ReviewRating } from '../scheduling/types.ts'
import { reviewKind, type ReviewData, type ReviewKind } from '../schemas/review.ts'

export type AnswerTerm = 'again' | 'lapse' | 'learned' | 'graded'

export function answerIs(
  term: AnswerTerm,
  kind: ReviewKind | string,
  rating: ReviewRating | string,
) {
  switch (term) {
    case 'again':
      return rating === 'again' && kind !== 'cram'
    case 'lapse':
      return rating === 'again' && kind === 'review'
    case 'learned':
      return kind === 'new'
    case 'graded':
      return kind === 'review'
  }
}

type Answer = Pick<ReviewData, 'previousState' | 'scheduled' | 'rating'> & { id?: string }

const reviewIs = (
  term: AnswerTerm,
  review: Answer,
  kinds?: ReadonlyMap<string, ReviewKind>,
): boolean => answerIs(term, reviewKind(review, kinds), review.rating)

export function retentionOf(graded: number, lapses: number): number | null {
  return graded ? 1 - lapses / graded : null
}

export const WEAK_SPOT_DAYS = 30

interface WeakSpot {
  cardId: string
  again: number
  answers: number
  durationMs: number
  lastAgainAt: number
}

export function weakSpotsOf(
  reviews: Iterable<Answer & { cardId: string; at: number; durationMs: number }>,
  {
    first,
    dayOf,
    has,
    kinds,
  }: {
    first: string
    dayOf: (at: number) => string
    has: (cardId: string) => boolean
    kinds?: ReadonlyMap<string, ReviewKind>
  },
): WeakSpot[] {
  const tally = new Map<string, WeakSpot>()
  for (const review of reviews) {
    if (!has(review.cardId) || reviewKind(review, kinds) === 'cram' || dayOf(review.at) < first)
      continue
    const row = tally.get(review.cardId) ?? {
      cardId: review.cardId,
      again: 0,
      answers: 0,
      durationMs: 0,
      lastAgainAt: -Infinity,
    }
    row.answers++
    row.durationMs += review.durationMs
    if (reviewIs('again', review, kinds)) {
      row.again++
      row.lastAgainAt = Math.max(row.lastAgainAt, review.at)
    }
    tally.set(review.cardId, row)
  }
  return [...tally.values()]
    .filter((row) => row.again > 0)
    .toSorted(
      (a, b) =>
        b.again - a.again ||
        b.lastAgainAt - a.lastAgainAt ||
        b.answers - a.answers ||
        a.cardId.localeCompare(b.cardId),
    )
}
