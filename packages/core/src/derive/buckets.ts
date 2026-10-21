import { reviewKind, type ReviewData, type ReviewKind } from '../schemas/review.ts'
import type { ReadTables, ReviewBucketRow, ReviewRow, Row, WriteTables } from '../tables.ts'

/** A review as the buckets count it: when, its rating and time, and its kind (`reviewKind`). */
export type Counted = Pick<ReviewData, 'at' | 'rating' | 'durationMs'> & {
  cardId: string
  kind: ReviewKind
}

/**
 * Whether the replay says how a review counts (`reviewKinds`): a scheduled one given in Keiko. An
 * imported review counts as its source recorded it, where it was made.
 */
export const derivesKind = (review: Pick<ReviewRow, 'scheduled' | 'importId'>) =>
  review.scheduled && review.importId === undefined

/** The replay's kinds of these reviews, where it has one (`reviewKinds`), by review id. */
export async function readReviewKinds(
  tables: Pick<ReadTables, 'getMany'>,
  reviews: readonly Pick<ReviewRow, 'id' | 'scheduled' | 'importId'>[],
): Promise<Map<string, ReviewKind>> {
  const ids = reviews.filter(derivesKind).map((review) => review.id)
  const kinds = new Map<string, ReviewKind>()
  if (ids.length === 0) return kinds
  for (const row of await tables.getMany('reviewKinds', ids)) if (row) kinds.set(row.id, row.kind)
  return kinds
}

/** These reviews as the buckets count them, each with its kind as it is now. */
export async function countedOf(
  tables: Pick<ReadTables, 'getMany'>,
  reviews: readonly ReviewRow[],
): Promise<Counted[]> {
  const kinds = await readReviewKinds(tables, reviews)
  return reviews.map((review) => counted(review, reviewKind(review, kinds)))
}

export const counted = (review: ReviewRow, kind: ReviewKind): Counted => ({
  cardId: review.cardId,
  at: review.at,
  rating: review.rating,
  durationMs: review.durationMs,
  kind,
})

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
  review: Counted,
  sign: 1 | -1,
): R | null {
  const { kind } = review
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
  R extends Counted,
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
 * Applies changes to buckets of `table`: each bucket read and written once, however many. The
 * global buckets (`reviewBuckets`) count reviews per 15-minute UTC bucket, for all-time stats
 * without reading every review: the same on every device; readers roll the buckets up into their
 * own study days.
 */
export async function changeBuckets<T extends 'reviewBuckets' | 'deckBuckets' | 'topicBuckets'>(
  tables: WriteTables,
  table: T,
  keyed: readonly {
    key: { id: string; blank: Row<T> }
    review: Counted
    sign: 1 | -1
  }[],
) {
  if (keyed.length === 0) return
  const ids = [...new Set(keyed.map(({ key }) => key.id))]
  const stored = await tables.getMany(table, ids)
  const existed = new Set(ids.filter((_, i) => stored[i]))
  const rows = new Map<string, Row<T> | null>(ids.map((id, i) => [id, stored[i] ?? null]))
  for (const { key, review, sign } of keyed) {
    const row = (rows.get(key.id) ?? key.blank) as Row<T> & ReviewBucketRow
    rows.set(key.id, tallied(row, review, sign))
  }
  const kept: Row<T>[] = []
  for (const [id, row] of rows) {
    if (row) kept.push(row)
    else if (existed.has(id)) await tables.delete(table, id)
  }
  await tables.putMany(table, kept)
}

/** Adds (`sign` 1) or removes (-1) reviews in their global buckets (`reviewBuckets`). */
export const changeGlobalBuckets = (
  tables: WriteTables,
  changes: readonly { review: Counted; sign: 1 | -1 }[],
) =>
  changeBuckets(
    tables,
    'reviewBuckets',
    changes.map(({ review, sign }) => ({ key: globalBucketKey(review.at), review, sign })),
  )
