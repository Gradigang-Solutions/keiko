import { reviewKind, type ReviewData } from '../events/review.ts'
import { defineProjection } from './define.ts'
import type { ReviewBucketRow, Row, WriteTables } from './tables.ts'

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
 * skip it): each bucket read and written once, however many reviews it takes (an import's batch).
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

/** Adds (`sign` 1) or removes (-1) one review in its bucket. */
async function count(tables: WriteTables, review: ReviewData, sign: 1 | -1) {
  const start = bucketStart(review.at)
  const id = String(start)
  const row = (await tables.get('reviewBuckets', id)) ?? {
    id,
    start,
    reviews: 0,
    durationMs: 0,
    counts: {},
  }
  const next = tallied(row, review, sign)
  if (next) await tables.put('reviewBuckets', next)
  else await tables.delete('reviewBuckets', id)
}

/**
 * Review counts per 15-minute UTC bucket (`reviewBuckets`), for all-time stats without reading
 * every review. Built from events alone, so every device builds the same table; readers roll the
 * buckets up into their own study days.
 */
export const reviewBucketsProjection = defineProjection({
  name: 'reviewBuckets',
  version: 4,
  tables: ['reviewBuckets'],
  handles: ['ReviewRecorded', 'ReviewUndone', 'ImportedHistoryRemoved'],
  async apply(event, tables) {
    if (event.type === 'ReviewRecorded') return count(tables, event.data, 1)
    if (event.type === 'ReviewUndone') return count(tables, event.data.review, -1)
    for (const review of event.data.reviews) await count(tables, review, -1)
  },
  async applyBatch(rows, tables) {
    const reviews = rows.flatMap((row) => (row.type === 'ReviewRecorded' ? [row.data] : []))
    await tallyAll(tables, 'reviewBuckets', reviews, (review) => {
      const start = bucketStart(review.at)
      const id = String(start)
      return [{ id, blank: { id, start, reviews: 0, durationMs: 0, counts: {} } }]
    })
  },
})
