import type { ReviewRating } from '../scheduling/types.ts'
import { reviewKind, type ReviewData, type ReviewKind } from '../schemas/review.ts'

/**
 * What an answer counts as in stats, by its kind (`reviewKind`) and rating: one definition per
 * term, used by every query and digest, whether it counts reviews or the buckets' tallies.
 * - `again`: an Again answer, learning steps included, cramming not.
 * - `lapse`: an Again answer on a card in review: what the scheduler counts as a lapse.
 * - `learned`: a new card's first answer, whatever the grade (as `introduced:` finds it).
 * - `graded`: an answer on a card in review: what retention is the share of.
 */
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

/**
 * Whether a review counts as `term` (`answerIs`), by its kind as the replay found it (`kinds`,
 * the derived `reviewKinds`) or else as stored.
 */
export const reviewIs = (
  term: AnswerTerm,
  review: Answer,
  kinds?: ReadonlyMap<string, ReviewKind>,
): boolean => answerIs(term, reviewKind(review, kinds), review.rating)

/**
 * Retention: the share of graded answers (on cards in review) that weren't lapses; null without
 * any. Every figure of retention comes with `graded`, so a small sample doesn't read as meaningful.
 */
export function retentionOf(graded: number, lapses: number): number | null {
  return graded ? 1 - lapses / graded : null
}

/** The days weak spots look back over: the topic page's and Ask AI why's. */
export const WEAK_SPOT_DAYS = 30

export interface WeakSpot {
  cardId: string
  /** Its Again answers (`answerIs('again')`). */
  again: number
  /** Its answers, cramming aside, and the time they took. */
  answers: number
  durationMs: number
  /** When it was last answered Again. */
  lastAgainAt: number
}

/**
 * The cards answered Again most among these reviews, from study day `first` on, cramming aside:
 * most Again first, then the latest Again, then the most answers. Cards never answered Again are
 * left out. The topic page shows the first of them, Ask AI why reads a few more, in this order.
 */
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
    /** The replay's kinds (`reviewKinds`), where they differ from the stored ones. */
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
