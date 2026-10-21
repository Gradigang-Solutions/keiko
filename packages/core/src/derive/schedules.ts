import {
  byReplayOrder,
  createScheduler,
  crammedUntil,
  dueWithHold,
  replayReviews,
  sinceCreation,
} from '../scheduling/index.ts'
import { reviewKind, type ReviewKind } from '../schemas/review.ts'
import { effectiveDeckSettings, isMature, schedulerParams } from '../scheduling/study.ts'
import {
  readSchedulingInputs,
  reschedulesSetting,
  schedulerKey,
  type SchedulingInputs,
} from '../scheduling/reschedule.ts'
import type { Scheduler } from '../scheduling/types.ts'
import { topicPathsOf } from '../domain/topics.ts'
import { sameJson } from '../json.ts'
import { CancelledError, type RebuildProgress, type WriteRun } from '../store.ts'
import {
  bucketStart,
  changeBuckets,
  changeGlobalBuckets,
  counted,
  derivesKind,
  countedOf,
  globalBucketKey,
  readReviewKinds,
  tallyAll,
  type Counted,
} from './buckets.ts'
import { newCardOrder } from '../domain/positions.ts'
import {
  type CardCount,
  type CardRow,
  type ReadTables,
  type ReviewKindRow,
  type ReviewRow,
  type Row,
  type RowChange,
  type ScheduleChangeRow,
  type ScheduleRow,
  type WriteTables,
} from '../tables.ts'
import type { SchedulingState } from '../scheduling/types.ts'

// Read once per batch of changes; dropped when decks, presets or settings change.
interface Context extends SchedulingInputs {
  schedulers: Map<string, Scheduler>
}
const contexts = new WeakMap<WriteTables, Context>()

async function contextFor(tables: WriteTables, deckId: string): Promise<Context> {
  const known = contexts.get(tables)
  if (known?.decks.has(deckId)) return known
  const context = {
    ...(await readSchedulingInputs(tables)),
    schedulers: new Map<string, Scheduler>(),
  }
  contexts.set(tables, context)
  return context
}

function schedulerOf(context: Context, deckId: string): Scheduler {
  let scheduler = context.schedulers.get(deckId)
  if (!scheduler) {
    scheduler = createScheduler(
      schedulerParams(
        effectiveDeckSettings(context.decks, deckId, context.defaults, context.presets),
        context.defaults.dayStart,
      ),
    )
    context.schedulers.set(deckId, scheduler)
  }
  return scheduler
}

type Arrived = ReviewRow

const PROGRESS_EVERY = 50
const READ_AHEAD = 500

async function reschedule(
  tables: WriteTables,
  cardIds: readonly string[],
  options: {
    preloaded?: ReadonlyMap<string, readonly ScheduleChangeRow[]> | undefined
    reviews?: ReadonlyMap<string, readonly Row<'reviews'>[]>
    arrived?: Arrived
    run?: WriteRun | undefined
    uncounted?: ReadonlySet<string> | 'all'
  } = {},
) {
  const { preloaded, reviews: reviewsHeld, arrived, run, uncounted } = options
  // Each card once: what a chunk reads ahead must never be one of its own writes.
  const ids = [...new Set(cardIds)]
  const long = run && ids.length > PROGRESS_EVERY
  let reviewsAhead: (readonly Row<'reviews'>[])[] | undefined
  let changesAhead: ScheduleChangeRow[][] | undefined
  let kindsAhead: Map<string, ReviewKind> | undefined
  let cards: (CardRow | undefined)[] = []
  let schedules: (ScheduleRow | undefined)[] = []
  // Written per chunk: nothing in it reads another card's schedule, and only this loop reads the
  // counts.
  let computed: ScheduleRow[] = []
  const counts = heldCounts(tables)
  let moves: TopicChange[] = []
  let deckMoves: DeckChange[] = []
  let globalMoves: { review: Counted; sign: 1 | -1 }[] = []
  let kindsWritten: ReviewKindRow[] = []
  let kindsGone: string[] = []
  const write = async () => {
    await tables.putMany('schedules', computed)
    await tables.putMany('reviewKinds', kindsWritten)
    for (const id of kindsGone) await tables.delete('reviewKinds', id)
    await counts.write()
    await changeTopicBuckets(tables, moves)
    await changeDeckBuckets(tables, deckMoves)
    await changeGlobalBuckets(tables, globalMoves)
    computed = []
    moves = []
    deckMoves = []
    globalMoves = []
    kindsWritten = []
    kindsGone = []
  }
  const isCounted = (review: ReviewRow) => uncounted !== 'all' && !uncounted?.has(review.id)
  for (const [done, cardId] of ids.entries()) {
    if (long && done % PROGRESS_EVERY === 0) {
      await run.progress({ done, total: ids.length })
      if (run.signal.aborted) throw new CancelledError()
    }
    const at = done % READ_AHEAD
    if (at === 0) {
      await write()
      const chunk = ids.slice(done, done + READ_AHEAD)
      cards = await tables.getMany('cards', chunk)
      schedules = await tables.getMany('schedules', chunk)
      if (!arrived) {
        reviewsAhead = reviewsHeld
          ? chunk.map((id) => reviewsHeld.get(id) ?? [])
          : await tables.whereMany('reviews', 'cardId', chunk)
        if (!preloaded) changesAhead = await tables.whereMany('scheduleChanges', 'cardId', chunk)
        if (uncounted !== 'all') kindsAhead = await readReviewKinds(tables, reviewsAhead.flat())
      }
    }
    let ownReviews: readonly Row<'reviews'>[] | undefined
    const reviewsOf = async () =>
      (ownReviews ??= reviewsAhead?.[at] ?? (await tables.where('reviews', 'cardId', cardId)))
    const card = cards[at]
    if (!card) continue
    const context = await contextFor(tables, card.deckId)
    const scheduler = schedulerOf(context, card.deckId)
    const before = schedules[at]
    const topics = topicPathsOf(card.tags)
    let kinds: Map<string, ReviewKind> | null = null
    let state: SchedulingState | null
    let heldUntil: number | null
    let last: ScheduleRow['last']
    let lastAt: number | null
    let recency: number | null
    if (
      arrived &&
      before &&
      arrived.scheduled &&
      sinceCreation(card, arrived) &&
      (before.last === null || byReplayOrder(before.last, arrived) < 0)
    ) {
      // Time never runs backwards for the scheduler.
      lastAt = Math.max(before.lastAt ?? -Infinity, arrived.at)
      state = scheduler.next(before.state, arrived.rating, lastAt, arrived.utcOffset)
      heldUntil = null
      last = { hlc: arrived.hlc, index: arrived.index, id: arrived.id }
      recency = Math.min(before.recency ?? Infinity, -arrived.at)
      const kind = before.state?.state ?? 'new'
      if (derivesKind(arrived) && kind !== arrived.previousState) {
        kindsWritten.push({ id: arrived.id, cardId, kind })
      }
    } else {
      const history = await reviewsOf()
      // A loop, not Math.max(...): a long history would overflow the argument list.
      let latest = -Infinity
      for (const review of history) latest = Math.max(latest, review.at)
      recency = Number.isFinite(latest) ? -latest : null
      // Replay them all, not the newest on top: a late-arriving older review must land right.
      const reviews = history.filter((review) => sinceCreation(card, review))
      const changes = (
        preloaded
          ? (preloaded.get(cardId) ?? [])
          : (changesAhead?.[at] ?? (await tables.where('scheduleChanges', 'cardId', cardId)))
      ).filter((change) => sinceCreation(card, change))
      const replayed = new Map<string, ReviewKind>()
      state = replayReviews(scheduler, reviews, changes, (review, _state, found) => {
        if (derivesKind(review)) replayed.set(review.id, found?.state ?? 'new')
      })
      kinds = replayed
      heldUntil = crammedUntil(state, reviews, changes, context.defaults.dayStart)
      const entries = [...reviews, ...changes]
      last = entries.reduce<ScheduleRow['last']>(
        (newest, entry) =>
          !newest || byReplayOrder(newest, entry) < 0
            ? { hlc: entry.hlc, index: entry.index, id: entry.id }
            : newest,
        null,
      )
      const times = [
        ...reviews.filter((review) => review.scheduled).map((review) => review.at),
        ...changes.map((change) => change.at),
      ]
      lastAt = times.length > 0 ? Math.max(...times) : null
    }
    // History counts in the card's current deck and topics, by the kinds the replay gives now.
    const deckMoved = before !== undefined && before.deckId !== card.deckId
    const topicsMoved = before !== undefined && !samePaths(before.topics, topics)
    if (kinds || deckMoved || topicsMoved) {
      const reviews = await reviewsOf()
      const known: ReadonlyMap<string, ReviewKind> =
        uncounted === 'all' ? new Map() : (kindsAhead ?? (await readReviewKinds(tables, reviews)))
      for (const review of reviews) {
        if (kinds) {
          const kind = kinds.get(review.id)
          const row = kind !== undefined && kind !== review.previousState ? kind : undefined
          if (row !== undefined && known.get(review.id) !== row) {
            kindsWritten.push({ id: review.id, cardId, kind: row })
          } else if (row === undefined && known.has(review.id)) kindsGone.push(review.id)
        }
        if (!isCounted(review)) continue
        const from = counted(review, reviewKind(review, known))
        const to = kinds ? counted(review, reviewKind(review, kinds)) : from
        const rekinded = from.kind !== to.kind
        if (rekinded) globalMoves.push({ review: from, sign: -1 }, { review: to, sign: 1 })
        if (!before) continue
        if (deckMoved || rekinded) {
          deckMoves.push({ deckId: before.deckId, review: from, sign: -1 })
          deckMoves.push({ deckId: card.deckId, review: to, sign: 1 })
        }
        if (rekinded) {
          moves.push({ paths: before.topics, review: from, sign: -1 })
          moves.push({ paths: topics, review: to, sign: 1 })
        } else if (topicsMoved) moves.push(...topicMoves(before.topics, topics, [from]))
      }
    }
    const dueAt = state ? dueWithHold(state.due, heldUntil) : null
    const active = !card.deleted && !card.suspended
    computed.push({
      id: cardId,
      deckId: card.deckId,
      state,
      heldUntil,
      due: active ? dueAt : null,
      buriedUntil: card.deleted ? null : card.buriedUntil,
      reviewDue: active && state?.state === 'review' ? dueAt : null,
      learningDue: active && state && state.state !== 'review' ? dueAt : null,
      newOrder: active && !state ? newCardOrder(card) : null,
      last,
      lastAt,
      recency: card.deleted ? null : recency,
      counted: await recount(counts, before?.counted ?? null, countOf(card, state)),
      topics,
    })
  }
  await write()
  if (long) await run.progress({ done: ids.length, total: ids.length })
}

function countOf(card: CardRow, state: SchedulingState | null): CardCount | null {
  if (card.deleted) return null
  return {
    deckId: card.deckId,
    new: !card.suspended && (!state || state.state === 'new'),
    mature: isMature(state),
    tags: card.tags,
  }
}

interface Counts {
  get(deckId: string): Promise<Row<'deckCounts'> | undefined>
  put(row: Row<'deckCounts'>): Promise<void>
  delete(deckId: string): Promise<void>
}

const countsIn = (tables: WriteTables): Counts => ({
  get: (deckId) => tables.get('deckCounts', deckId),
  put: (row) => tables.put('deckCounts', row),
  delete: (deckId) => tables.delete('deckCounts', deckId),
})

function heldCounts(tables: WriteTables) {
  const held = new Map<string, Row<'deckCounts'> | null>()
  const counts: Counts & { write(): Promise<void> } = {
    async get(deckId) {
      const row = held.has(deckId) ? held.get(deckId) : await tables.get('deckCounts', deckId)
      return row ?? undefined
    },
    async put(row) {
      held.set(row.id, row)
    },
    async delete(deckId) {
      held.set(deckId, null)
    },
    async write() {
      const rows: Row<'deckCounts'>[] = []
      for (const [deckId, row] of held) {
        if (row) rows.push(row)
        else if (await tables.get('deckCounts', deckId)) await tables.delete('deckCounts', deckId)
      }
      await tables.putMany('deckCounts', rows)
      held.clear()
    },
  }
  return counts
}

async function recount(
  tables: Counts,
  was: CardCount | null,
  is: CardCount | null,
): Promise<CardCount | null> {
  if (sameCount(was, is)) return is
  if (was) await addCount(tables, was, -1)
  if (is) await addCount(tables, is, 1)
  return is
}

const sameCount = (a: CardCount | null, b: CardCount | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.deckId === b.deckId &&
    a.new === b.new &&
    a.mature === b.mature &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, i) => tag === b.tags[i]))

async function addCount(tables: Counts, count: CardCount, sign: 1 | -1) {
  const row = (await tables.get(count.deckId)) ?? {
    id: count.deckId,
    cards: 0,
    new: 0,
    mature: 0,
    tags: {},
  }
  const tags = { ...row.tags }
  for (const tag of count.tags) {
    const n = (tags[tag] ?? 0) + sign
    if (n === 0) delete tags[tag]
    else tags[tag] = n
  }
  const next = {
    ...row,
    cards: row.cards + sign,
    new: row.new + (count.new ? sign : 0),
    mature: row.mature + (count.mature ? sign : 0),
    tags,
  }
  if (next.cards === 0) await tables.delete(row.id)
  else await tables.put(next)
}

async function retag(tables: WriteTables, cards: readonly CardRow[]) {
  const rows = await tables.getMany(
    'schedules',
    cards.map((card) => card.id),
  )
  const moved: { card: CardRow; from: string[]; to: string[] }[] = []
  for (const [i, card] of cards.entries()) {
    const row = rows[i]
    if (!row) continue
    const count = await recount(countsIn(tables), row.counted, countOf(card, row.state))
    const topics = topicPathsOf(card.tags)
    const retopiced = !samePaths(topics, row.topics)
    if (retopiced) moved.push({ card, from: row.topics, to: topics })
    if (count !== row.counted || retopiced) {
      await tables.put('schedules', { ...row, counted: count, topics })
    }
  }
  const histories = await tables.whereMany(
    'reviews',
    'cardId',
    moved.map(({ card }) => card.id),
  )
  const kinds = await readReviewKinds(tables, histories.flat())
  await changeTopicBuckets(
    tables,
    moved.flatMap(({ from, to }, i) =>
      topicMoves(
        from,
        to,
        histories[i]!.map((review) => counted(review, reviewKind(review, kinds))),
      ),
    ),
  )
}

function deckBucketKey(deckId: string, at: number) {
  const start = bucketStart(at)
  const id = `${deckId}:${start}`
  return { id, blank: { id, deckId, start, reviews: 0, durationMs: 0, counts: {} } }
}

interface DeckChange {
  deckId: string
  review: Counted
  sign: 1 | -1
}

const samePaths = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((path, i) => path === b[i])

function topicBucketKey(path: string, at: number) {
  const start = bucketStart(at)
  const id = `${start}:${path}`
  return { id, blank: { id, path, start, reviews: 0, durationMs: 0, counts: {} } }
}

interface TopicChange {
  paths: readonly string[]
  review: Counted
  sign: 1 | -1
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

async function bucketHistory(
  tables: WriteTables,
  where: Pick<ScheduleRow, 'deckId' | 'topics'>,
  reviews: readonly Counted[],
  sign: 1 | -1,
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

async function allChanges(tables: ReadTables): Promise<Map<string, ScheduleChangeRow[]>> {
  const byCard = new Map<string, ScheduleChangeRow[]>()
  for (const change of await tables.all('scheduleChanges')) {
    const list = byCard.get(change.cardId)
    if (list) list.push(change)
    else byCard.set(change.cardId, [change])
  }
  return byCard
}

// A deleted or vanished deck's record goes, so a restored deck is recalculated.
async function recordSchedulers(tables: WriteTables, context: SchedulingInputs): Promise<string[]> {
  const changed: string[] = []
  for (const record of await tables.all('deckSchedulers')) {
    if (!context.decks.has(record.id)) await tables.delete('deckSchedulers', record.id)
  }
  for (const deck of context.decks.values()) {
    if (deck.deleted) {
      if (await tables.get('deckSchedulers', deck.id))
        await tables.delete('deckSchedulers', deck.id)
      continue
    }
    const params = schedulerKey(context, deck.id)
    if ((await tables.get('deckSchedulers', deck.id))?.params === params) continue
    await tables.put('deckSchedulers', { id: deck.id, params })
    changed.push(deck.id)
  }
  return changed
}

// Found by comparing with the recorded schedulers, not from the change itself, so a change
// that came through sync recalculates exactly what differs here.
async function rescheduleChanged(
  tables: WriteTables,
  run: WriteRun | undefined,
  uncounted: ReadonlySet<string>,
) {
  const context = {
    ...(await readSchedulingInputs(tables)),
    schedulers: new Map<string, Scheduler>(),
  }
  contexts.set(tables, context)
  const cardIds: string[] = []
  for (const deckId of await recordSchedulers(tables, context)) {
    for (const card of await tables.where('cards', 'deckId', deckId)) cardIds.push(card.id)
  }
  if (cardIds.length === 0) return
  const preloaded = cardIds.length >= REBUILD_BATCH ? await allChanges(tables) : undefined
  await reschedule(tables, cardIds, { preloaded, run, uncounted })
}

const REBUILD_BATCH = 1000

const scheduledFields = [
  'deleted',
  'deckId',
  'suspended',
  'buriedUntil',
  'createdHlc',
  'createdPosition',
  'order',
] as const

const scheduleMoved = (before: CardRow, after: CardRow) =>
  scheduledFields.some((field) => !sameJson(before[field] ?? null, after[field] ?? null))

function push<V>(map: Map<string, V[]>, key: string, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

// Rows arrive in any order: a card can come after its reviews.
export async function deriveSchedules(
  changes: readonly RowChange[],
  tables: WriteTables,
  retagged: ReadonlySet<string>,
  run?: WriteRun,
) {
  let inputsChanged = false
  const added = new Map<string, ReviewRow[]>()
  const removed = new Map<string, ReviewRow[]>()
  const touched = new Set<string>()
  for (const change of changes) {
    switch (change.table) {
      case 'decks':
      case 'presets':
        inputsChanged = true
        break
      case 'settings':
        if (reschedulesSetting(change.id)) inputsChanged = true
        break
      case 'reviews': {
        const before = change.before as ReviewRow | null
        const after = change.after as ReviewRow | null
        if (before && after && sameJson(before, after)) break
        if (before) push(removed, before.cardId, before)
        if (after) push(added, after.cardId, after)
        break
      }
      case 'scheduleChanges': {
        const before = change.before as ScheduleChangeRow | null
        const after = change.after as ScheduleChangeRow | null
        if (before) touched.add(before.cardId)
        if (after) touched.add(after.cardId)
        break
      }
      case 'cards': {
        const before = change.before as CardRow | null
        const after = change.after as CardRow | null
        if (!before || !after || scheduleMoved(before, after)) touched.add(change.id)
        break
      }
    }
  }

  // Gone reviews leave their buckets as the kind they counted as, before any history moves.
  const gone = [...removed.values()].flat()
  const goneKinds = await readReviewKinds(tables, gone)
  const goneCounted = new Map(
    gone.map((review) => [review, counted(review, reviewKind(review, goneKinds))]),
  )
  await changeGlobalBuckets(
    tables,
    [...goneCounted.values()].map((review) => ({ review, sign: -1 as const })),
  )
  const removedIds = [...removed.keys()]
  const removedRows = await tables.getMany('schedules', removedIds)
  for (const [i, cardId] of removedIds.entries()) {
    const row = removedRows[i]
    const reviews = removed.get(cardId)!.map((review) => goneCounted.get(review)!)
    if (row) await bucketHistory(tables, row, reviews, -1)
  }
  for (const id of goneKinds.keys()) await tables.delete('reviewKinds', id)

  const arrivals = new Set([...added.values()].flat().map((review) => review.id))
  if (inputsChanged) {
    contexts.delete(tables)
    await rescheduleChanged(tables, run, arrivals)
  }

  const ids = [...new Set([...touched, ...added.keys(), ...removed.keys(), ...retagged])]
  if (ids.length === 0) return
  const cards = await tables.getMany('cards', ids)
  const rows = await tables.getMany('schedules', ids)
  const fresh: CardRow[] = []
  const stepped: { card: CardRow; review: ReviewRow }[] = []
  const recomputed: CardRow[] = []
  const tagsOnly: CardRow[] = []
  for (const [i, cardId] of ids.entries()) {
    const card = cards[i]
    const row = rows[i]
    if (!card) {
      // Take out what was counted, not reviews arriving with the removal (a sync brings both).
      if (row) await forget(tables, row, new Set((added.get(cardId) ?? []).map((r) => r.id)))
      continue
    }
    if (!row) fresh.push(card)
    const arriving = added.get(cardId)
    if (
      row &&
      arriving?.length === 1 &&
      !touched.has(cardId) &&
      !removed.has(cardId) &&
      !retagged.has(cardId)
    ) {
      stepped.push({ card, review: arriving[0]! })
    } else if (!row || touched.has(cardId) || added.has(cardId) || removed.has(cardId)) {
      recomputed.push(card)
    } else tagsOnly.push(card)
  }

  for (const { card, review } of stepped) {
    await reschedule(tables, [card.id], { arrived: { ...review }, uncounted: arrivals })
  }
  await reschedule(
    tables,
    recomputed.map((card) => card.id),
    { run, uncounted: arrivals },
  )
  if (tagsOnly.length > 0) await retag(tables, tagsOnly)

  const newcomers = await countedOf(tables, [...added.values()].flat())
  await tallyAll(tables, 'reviewBuckets', newcomers, (review) => [globalBucketKey(review.at)])

  const freshIds = new Set(fresh.map((card) => card.id))
  const histories = await tables.whereMany(
    'reviews',
    'cardId',
    fresh.map((card) => card.id),
  )
  const arriving = [
    ...histories.flat(),
    ...[...added.entries()]
      .filter(([cardId]) => !freshIds.has(cardId))
      .flatMap(([, reviews]) => reviews),
  ]
  const cardIds = [...new Set(arriving.map((review) => review.cardId))]
  const schedules = await tables.getMany('schedules', cardIds)
  const where = new Map(cardIds.map((cardId, i) => [cardId, schedules[i]]))
  const known = await countedOf(
    tables,
    arriving.filter((review) => where.get(review.cardId)),
  )
  await tallyAll(tables, 'deckBuckets', known, (review) => [
    deckBucketKey(where.get(review.cardId)!.deckId, review.at),
  ])
  await tallyAll(tables, 'topicBuckets', known, (review) =>
    where.get(review.cardId)!.topics.map((path) => topicBucketKey(path, review.at)),
  )
}

async function forget(tables: WriteTables, row: ScheduleRow, uncounted: ReadonlySet<string>) {
  const reviews = (await tables.where('reviews', 'cardId', row.id)).filter(
    (review) => !uncounted.has(review.id),
  )
  const kinds = await readReviewKinds(tables, reviews)
  const was = reviews.map((review) => counted(review, reviewKind(review, kinds)))
  await bucketHistory(tables, row, was, -1)
  const rekinded = reviews.flatMap((review, i) => {
    const is = counted(review, reviewKind(review))
    return is.kind === was[i]!.kind
      ? []
      : [
          { review: was[i]!, sign: -1 as const },
          { review: is, sign: 1 as const },
        ]
  })
  await changeGlobalBuckets(tables, rekinded)
  for (const id of kinds.keys()) await tables.delete('reviewKinds', id)
  await recount(countsIn(tables), row.counted, null)
  await tables.delete('schedules', row.id)
}

export async function rebuildSchedules(
  tables: WriteTables,
  progress: (progress: RebuildProgress) => void,
) {
  const cards = await tables.all('cards')
  const deckOf = new Map(cards.map((card) => [card.id, card.deckId]))
  const topicsOf = new Map(cards.map((card) => [card.id, topicPathsOf(card.tags)]))
  const reviews = await tables.all('reviews')
  const ids = cards.map((card) => card.id)
  const changes = await allChanges(tables)
  // From the reviews in hand: reading each card's again costs a phone most of a rebuild.
  const reviewsOf = new Map<string, Row<'reviews'>[]>()
  for (const review of reviews) push(reviewsOf, review.cardId, review)
  for (let done = 0; done < ids.length; done += REBUILD_BATCH) {
    await reschedule(tables, ids.slice(done, done + REBUILD_BATCH), {
      preloaded: changes,
      reviews: reviewsOf,
      uncounted: 'all',
    })
    progress({ done: Math.min(done + REBUILD_BATCH, ids.length), total: ids.length })
  }
  const kinds = new Map((await tables.all('reviewKinds')).map((row) => [row.id, row.kind]))
  const all = reviews.map((review) => counted(review, reviewKind(review, kinds)))
  await tallyAll(tables, 'reviewBuckets', all, (review) => [globalBucketKey(review.at)])
  await tallyAll(tables, 'deckBuckets', all, (review) => {
    const deckId = deckOf.get(review.cardId)
    return deckId ? [deckBucketKey(deckId, review.at)] : []
  })
  await tallyAll(tables, 'topicBuckets', all, (review) =>
    (topicsOf.get(review.cardId) ?? []).map((path) => topicBucketKey(path, review.at)),
  )
  await recordSchedulers(tables, await readSchedulingInputs(tables))
}
