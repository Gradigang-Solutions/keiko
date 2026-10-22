import { reviewKind, type ReviewData, type ReviewKind } from '../schemas/review.ts'
import type {
  ReadTables,
  ReviewBucketRow,
  ReviewRow,
  Row,
  ScheduleRow,
  WriteTables,
} from '../tables.ts'

export type Counted = Pick<ReviewData, 'at' | 'rating' | 'durationMs'> & {
  cardId: string
  kind: ReviewKind
}

export const derivesKind = (review: Pick<ReviewRow, 'scheduled' | 'importId'>) =>
  review.scheduled && review.importId === undefined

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

// 15 minutes, so every UTC offset (+5:30, +5:45) lands on a bucket boundary.
export const BUCKET_MS = 15 * 60 * 1000

const bucketStart = (at: number) => Math.floor(at / BUCKET_MS) * BUCKET_MS

// A bucket back to zero goes: the same whether a review came and went or never came.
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

async function tallyAll<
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

function globalBucketKey(at: number) {
  const start = bucketStart(at)
  const id = String(start)
  return { id, blank: { id, start, reviews: 0, durationMs: 0, counts: {} } }
}

async function changeBuckets<T extends 'reviewBuckets' | 'deckBuckets' | 'topicBuckets'>(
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

export const changeGlobalBuckets = (
  tables: WriteTables,
  changes: readonly { review: Counted; sign: 1 | -1 }[],
) =>
  changeBuckets(
    tables,
    'reviewBuckets',
    changes.map(({ review, sign }) => ({ key: globalBucketKey(review.at), review, sign })),
  )

type Sign = 1 | -1

function deckBucketKey(deckId: string, at: number) {
  const start = bucketStart(at)
  const id = `${deckId}:${start}`
  return { id, blank: { id, deckId, start, reviews: 0, durationMs: 0, counts: {} } }
}

function topicBucketKey(path: string, at: number) {
  const start = bucketStart(at)
  const id = `${start}:${path}`
  return { id, blank: { id, path, start, reviews: 0, durationMs: 0, counts: {} } }
}

/** Where a card's reviews are tallied besides the global buckets. */
export type Place = Pick<ScheduleRow, 'deckId' | 'topics'>

interface DeckChange {
  deckId: string
  review: Counted
  sign: Sign
}

interface TopicChange {
  paths: readonly string[]
  review: Counted
  sign: Sign
}

const changeTopicBuckets = (tables: WriteTables, changes: readonly TopicChange[]) =>
  changeBuckets(
    tables,
    'topicBuckets',
    changes.flatMap(({ paths, review, sign }) =>
      paths.map((path) => ({ key: topicBucketKey(path, review.at), review, sign })),
    ),
  )

const changeDeckBuckets = (tables: WriteTables, changes: readonly DeckChange[]) =>
  changeBuckets(
    tables,
    'deckBuckets',
    changes.map(({ deckId, review, sign }) => ({
      key: deckBucketKey(deckId, review.at),
      review,
      sign,
    })),
  )

export const samePaths = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((path, i) => path === b[i])

function topicMoves(
  from: readonly string[],
  to: readonly string[],
  reviews: readonly Counted[],
): TopicChange[] {
  const gone = from.filter((path) => !to.includes(path))
  const came = to.filter((path) => !from.includes(path))
  return reviews.flatMap((review) => [
    { paths: gone, review, sign: -1 as const },
    { paths: came, review, sign: 1 as const },
  ])
}

/** The reviews' history moves between topics, as a card's tags changed. */
export const retopicBuckets = (
  tables: WriteTables,
  moved: readonly { from: readonly string[]; to: readonly string[]; reviews: readonly Counted[] }[],
) =>
  changeTopicBuckets(
    tables,
    moved.flatMap(({ from, to, reviews }) => topicMoves(from, to, reviews)),
  )

export async function bucketHistory(
  tables: WriteTables,
  where: Place,
  reviews: readonly Counted[],
  sign: Sign,
) {
  await changeDeckBuckets(
    tables,
    reviews.map((review) => ({ deckId: where.deckId, review, sign })),
  )
  await changeTopicBuckets(
    tables,
    reviews.map((review) => ({ paths: where.topics, review, sign })),
  )
}

/** Gathers the bucket changes of reviews whose kind, deck or topics changed, written at once. */
export function bucketMoves() {
  let topics: TopicChange[] = []
  let decks: DeckChange[] = []
  let global: { review: Counted; sign: Sign }[] = []
  return {
    // A card new to the schedules has no buckets to move between, except for its kind.
    move(from: Counted, to: Counted, was: Place | undefined, is: Place) {
      const rekinded = from.kind !== to.kind
      if (rekinded) global.push({ review: from, sign: -1 }, { review: to, sign: 1 })
      if (!was) return
      if (was.deckId !== is.deckId || rekinded) {
        decks.push({ deckId: was.deckId, review: from, sign: -1 })
        decks.push({ deckId: is.deckId, review: to, sign: 1 })
      }
      if (rekinded) {
        topics.push({ paths: was.topics, review: from, sign: -1 })
        topics.push({ paths: is.topics, review: to, sign: 1 })
      } else if (!samePaths(was.topics, is.topics)) {
        topics.push(...topicMoves(was.topics, is.topics, [from]))
      }
    },
    async write(tables: WriteTables) {
      await changeTopicBuckets(tables, topics)
      await changeDeckBuckets(tables, decks)
      await changeGlobalBuckets(tables, global)
      topics = []
      decks = []
      global = []
    },
  }
}

export const tallyGlobal = (tables: WriteTables, reviews: readonly Counted[]) =>
  tallyAll(tables, 'reviewBuckets', reviews, (review) => [globalBucketKey(review.at)])

/** Adds the reviews to the deck and topic buckets of their card's place; none without one. */
export async function tallyPlaces(
  tables: WriteTables,
  reviews: readonly Counted[],
  placeOf: (cardId: string) => Place | undefined,
) {
  await tallyAll(tables, 'deckBuckets', reviews, (review) => {
    const place = placeOf(review.cardId)
    return place ? [deckBucketKey(place.deckId, review.at)] : []
  })
  await tallyAll(tables, 'topicBuckets', reviews, (review) =>
    (placeOf(review.cardId)?.topics ?? []).map((path) => topicBucketKey(path, review.at)),
  )
}
