import { reviewKind, type ReviewData } from '../events/review.ts'
import { defineProjection } from './define.ts'
import type { ReviewBucketRow, Row, WriteTables } from './tables.ts'

/** Bucket width: 15 minutes, so every UTC offset (India's +5:30, Nepal's +5:45) lands on a boundary. */
export const BUCKET_MS = 15 * 60 * 1000

/** The start of the bucket `at` falls in. */
export const bucketStart = (at: number) => Math.floor(at / BUCKET_MS) * BUCKET_MS

/** `row` with one review added (`sign` 1) or removed (-1); null once it holds none. */
export function tallied<R extends ReviewBucketRow>(
  row: R,
  review: Omit<ReviewData, 'reviewId'>,
  sign: 1 | -1,
): R | null {
  const kind = reviewKind(review)
  const byRating = { ...row.counts[kind] }
  byRating[review.rating] = (byRating[review.rating] ?? 0) + sign
  const reviews = row.reviews + sign
  if (reviews === 0) return null
  return {
    ...row,
    reviews,
    durationMs: row.durationMs + sign * review.durationMs,
    counts: { ...row.counts, [kind]: byRating },
  }
}

/**
 * Adds reviews to the buckets of `table` (`keyOf` names a review's bucket, or null to skip it):
 * each bucket read and written once, however many reviews it takes (an import's batch).
 */
export async function tallyAll<
  T extends 'reviewBuckets' | 'deckBuckets',
  R extends Omit<ReviewData, 'reviewId'>,
>(
  tables: WriteTables,
  table: T,
  reviews: readonly R[],
  keyOf: (review: R) => { id: string; blank: Row<T> } | null,
) {
  const touched = new Map<string, Row<T>>()
  for (const review of reviews) {
    const key = keyOf(review)
    if (!key) continue
    const row = touched.get(key.id) ?? (await tables.get(table, key.id)) ?? key.blank
    // Adding never empties a bucket.
    touched.set(key.id, tallied(row as Row<T> & ReviewBucketRow, review, 1)!)
  }
  for (const row of touched.values()) await tables.put(table, row)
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
  version: 3,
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
      return { id, blank: { id, start, reviews: 0, durationMs: 0, counts: {} } }
    })
  },
})
