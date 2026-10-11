import { reviewKind, type ReviewData } from '../events/review.ts'
import { defineProjection } from './define.ts'
import type { WriteTables } from './tables.ts'

/** Bucket width: 15 minutes, so every UTC offset (India's +5:30, Nepal's +5:45) lands on a boundary. */
export const BUCKET_MS = 15 * 60 * 1000

/** Adds (`sign` 1) or removes (-1) one review in its bucket. */
async function count(tables: WriteTables, review: ReviewData, sign: 1 | -1) {
  const start = Math.floor(review.at / BUCKET_MS) * BUCKET_MS
  const id = String(start)
  const row = (await tables.get('reviewBuckets', id)) ?? {
    id,
    start,
    reviews: 0,
    durationMs: 0,
    counts: {},
  }
  const kind = reviewKind(review)
  const byRating = { ...row.counts[kind] }
  byRating[review.rating] = (byRating[review.rating] ?? 0) + sign
  const next = {
    ...row,
    reviews: row.reviews + sign,
    durationMs: row.durationMs + sign * review.durationMs,
    counts: { ...row.counts, [kind]: byRating },
  }
  if (next.reviews === 0) await tables.delete('reviewBuckets', id)
  else await tables.put('reviewBuckets', next)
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
})
