import { reviewKind, type ReviewData } from '../schemas/review.ts'
import type { ReviewBucketRow, Row, WriteTables } from '../tables.ts'

/** Bucket width: 15 minutes, so every UTC offset (India's +5:30, Nepal's +5:45) lands on a boundary. */
export const BUCKET_MS = 15 * 60 * 1000

/** The start of the bucket `at` falls in. */
export const bucketStart = (at: number) => Math.floor(at / BUCKET_MS) * BUCKET_MS

/**
 * `row` with one review added (`sign` 1) or removed (-1); null once it holds none. A count back
 * to zero goes, so a bucket is the same whether a review came and went or never came.
 */
export function tallied<R extends ReviewBucketRow>(
  row: R,
  review: Omit<ReviewData, 'reviewId'>,
  sign: 1 | -1,
): R | null {
  const kind = reviewKind(review)
  const byRating = { ...row.counts[kind] }
  const left = (byRating[review.rating] ?? 0) + sign
  if (left === 0) delete byRating[review.rating]
  else byRating[review.rating] = left
  const counts = { ...row.counts, [kind]: byRating }
  if (Object.keys(byRating).length === 0) delete counts[kind]
  const reviews = row.reviews + sign
  if (reviews === 0) return null
  return { ...row, reviews, durationMs: row.durationMs + sign * review.durationMs, counts }
}

/**
 * Adds reviews to the buckets of `table` (`keysOf` names the buckets a review counts in, none to
 * skip it): each bucket read and written once, however many reviews it takes (an import's step).
 */
export async function tallyAll<
  T extends 'reviewBuckets' | 'deckBuckets' | 'topicBuckets',
  R extends Omit<ReviewData, 'reviewId'>,
>(
  tables: WriteTables,
  table: T,
  reviews: readonly R[],
  keysOf: (review: R) => readonly { id: string; blank: Row<T> }[],
) {
  const keys = reviews.map(keysOf)
  const ids = [...new Set(keys.flatMap((list) => list.map((key) => key.id)))]
  const stored = await tables.getMany(table, ids)
  const touched = new Map<string, Row<T>>()
  ids.forEach((id, i) => {
    if (stored[i]) touched.set(id, stored[i])
  })
  for (const [i, review] of reviews.entries()) {
    for (const key of keys[i]!) {
      const row = touched.get(key.id) ?? key.blank
      // Adding never empties a bucket.
      touched.set(key.id, tallied(row as Row<T> & ReviewBucketRow, review, 1)!)
    }
  }
  await tables.putMany(table, [...touched.values()])
}

/** The global bucket a review at `at` counts in, and an empty one to start it. */
export function globalBucketKey(at: number) {
  const start = bucketStart(at)
  const id = String(start)
  return { id, blank: { id, start, reviews: 0, durationMs: 0, counts: {} } }
}

/**
 * Adds (`sign` 1) or removes (-1) one review in its global bucket (`reviewBuckets`): review counts
 * per 15-minute UTC bucket, for all-time stats without reading every review. The same on every
 * device; readers roll the buckets up into their own study days.
 */
export async function countGlobal(
  tables: WriteTables,
  review: Omit<ReviewData, 'reviewId'>,
  sign: 1 | -1,
) {
  const key = globalBucketKey(review.at)
  const next = tallied((await tables.get('reviewBuckets', key.id)) ?? key.blank, review, sign)
  if (next) await tables.put('reviewBuckets', next)
  else await tables.delete('reviewBuckets', key.id)
}
