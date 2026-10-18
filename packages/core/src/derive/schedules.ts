import {
  byReplayOrder,
  createScheduler,
  crammedUntil,
  dueWithHold,
  replayReviews,
  sinceCreation,
} from '../scheduling/index.ts'
import type { ReviewData } from '../schemas/review.ts'
import { effectiveDeckSettings, MATURE_DAYS, schedulerParams } from '../scheduling/study.ts'
import {
  readSchedulingInputs,
  reschedulesSetting,
  schedulerKey,
  type SchedulingInputs,
} from '../scheduling/reschedule.ts'
import type { ScheduledReview, Scheduler } from '../scheduling/types.ts'
import { isStatusTag, topicLineage } from '../domain/topics.ts'
import { sameJson } from '../json.ts'
import { CancelledError, type RebuildProgress, type WriteRun } from '../store.ts'
import { bucketStart, countGlobal, globalBucketKey, tallied, tallyAll } from './buckets.ts'
import {
  newOrderKey,
  type CardCount,
  type CardRow,
  type ReadTables,
  type ReviewBucketRow,
  type ReviewRow,
  type Row,
  type RowChange,
  type ScheduleChangeRow,
  type ScheduleRow,
  type WriteTables,
} from '../tables.ts'
import type { SchedulingState } from '../scheduling/types.ts'

/**
 * What schedules are computed with, read once per batch of changes (a transaction, a page of a
 * sync): the decks, presets, global settings and each deck's scheduler. Dropped on a change to
 * any of them, and read again for a deck it doesn't know (made in the same batch).
 */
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

/** A review that arrived, as a schedule may take one step with it. */
type Arrived = ScheduledReview & { hlc: string; index: number; id: string }

/** How often a long recalculation reports its progress and checks it isn't cancelled, in cards. */
const PROGRESS_EVERY = 50
/** Cards whose rows a recalculation reads at a time. */
const READ_AHEAD = 500

/**
 * Recomputes these cards' schedules from their reviews and schedule changes, in replay order, with
 * their decks' settings. `preloaded`: every card's changes, read once by a caller recomputing
 * every card; `reviews`, every card's reviews (a rebuild has them in hand). `arrived`: the review that changed the card; when it comes after everything the
 * card has (the usual case: a grade), the state takes one step from it instead of replaying the
 * card's whole history.
 * `run`: a recalculation of many cards reports its progress to it, and stops when it's cancelled.
 */
async function reschedule(
  tables: WriteTables,
  cardIds: readonly string[],
  options: {
    preloaded?: ReadonlyMap<string, readonly ScheduleChangeRow[]> | undefined
    reviews?: ReadonlyMap<string, readonly Row<'reviews'>[]>
    arrived?: Arrived
    run?: WriteRun | undefined
    /** Reviews not counted in any deck's buckets yet (an import batch's): a move leaves them. */
    uncounted?: ReadonlySet<string>
  } = {},
) {
  const { preloaded, reviews: reviewsHeld, arrived, run, uncounted } = options
  // Each card once: what's read ahead for a chunk is never one of its own writes.
  const ids = [...new Set(cardIds)]
  const long = run && ids.length > PROGRESS_EVERY
  // A chunk's cards, schedules, reviews and changes in a few reads, not a few per card. A
  // review taking one step (`arrived`) reads no history: it's read when needed.
  let reviewsAhead: (readonly Row<'reviews'>[])[] | undefined
  let changesAhead: ScheduleChangeRow[][] | undefined
  let cards: (CardRow | undefined)[] = []
  let schedules: (ScheduleRow | undefined)[] = []
  // A chunk's schedules and deck counts are written together: nothing in it reads another
  // card's schedule, and only this loop reads the counts.
  let computed: ScheduleRow[] = []
  const counts = heldCounts(tables)
  let moves: TopicChange[] = []
  let deckMoves: DeckChange[] = []
  const write = async () => {
    await tables.putMany('schedules', computed)
    await counts.write()
    await changeTopicBuckets(tables, moves)
    await changeDeckBuckets(tables, deckMoves)
    computed = []
    moves = []
    deckMoves = []
  }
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
      }
    }
    const reviewsOf = async () =>
      reviewsAhead?.[at] ?? (await tables.where('reviews', 'cardId', cardId))
    const card = cards[at]
    if (!card) continue
    const context = await contextFor(tables, card.deckId)
    const scheduler = schedulerOf(context, card.deckId)
    const before = schedules[at]
    // A card's history counts in the deck it's in now: moving it (or making it again elsewhere)
    // moves its reviews' buckets.
    if (before && before.deckId !== card.deckId) {
      for (const review of await reviewsOf()) {
        if (uncounted?.has(review.id)) continue
        deckMoves.push({ deckId: before.deckId, review, sign: -1 })
        deckMoves.push({ deckId: card.deckId, review, sign: 1 })
      }
    }
    // And in the topics its tags reach now.
    const topics = topicPathsOf(card.tags)
    if (before && !samePaths(before.topics, topics)) {
      moves.push(...topicMoves(before.topics, topics, await reviewsOf(), uncounted))
    }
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
      // As the replay would go on: time never runs backwards for the scheduler.
      lastAt = Math.max(before.lastAt ?? -Infinity, arrived.at)
      state = scheduler.next(before.state, arrived.rating, lastAt, arrived.utcOffset)
      // A scheduled review is the newest entry: no cram hold.
      heldUntil = null
      last = { hlc: arrived.hlc, index: arrived.index, id: arrived.id }
      recency = Math.min(before.recency ?? Infinity, -arrived.at)
    } else {
      const history = await reviewsOf()
      // A loop, not Math.max(...): a long history would overflow the argument list.
      let latest = -Infinity
      for (const review of history) latest = Math.max(latest, review.at)
      recency = Number.isFinite(latest) ? -latest : null
      // A card made again starts new: only reviews after its creation count. Replaying them
      // all (not applying the newest on top) is what makes a late-arriving older review land
      // right.
      const reviews = history.filter((review) => sinceCreation(card, review))
      const changes =
        // Each card's changes are read with its reviews, one read each, whatever the table
        // holds (an import can bring many); a recompute of every card reads them all at once.
        (
          preloaded
            ? (preloaded.get(cardId) ?? [])
            : (changesAhead?.[at] ?? (await tables.where('scheduleChanges', 'cardId', cardId)))
        ).filter((change) => sinceCreation(card, change))
      state = replayReviews(scheduler, reviews, changes)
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
    const dueAt = state ? dueWithHold(state.due, heldUntil) : null
    // Only cards that can be studied are in the due and new-card indexes: a suspended or
    // deleted card is never read (and discarded) by the queue.
    const active = !card.deleted && !card.suspended
    computed.push({
      id: cardId,
      deckId: card.deckId,
      state,
      heldUntil,
      due: active ? dueAt : null,
      availableAt: active && dueAt !== null ? Math.max(dueAt, card.buriedUntil ?? 0) : null,
      reviewDue: active && state?.state === 'review' ? dueAt : null,
      learningDue: active && state && state.state !== 'review' ? dueAt : null,
      newOrder:
        active && !state
          ? newOrderKey(
              card.order?.hlc ?? card.createdHlc,
              card.order?.position ?? card.createdPosition,
            )
          : null,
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

/** What a card adds to its deck's counts, in this state; null for a deleted card. */
function countOf(card: CardRow, state: SchedulingState | null): CardCount | null {
  if (card.deleted) return null
  return {
    deckId: card.deckId,
    new: !state || state.state === 'new',
    mature: state?.state === 'review' && state.interval >= MATURE_DAYS,
    tags: card.tags,
  }
}

/** Moves a card's count in its deck's counts from what it was to what it is; returns the latter. */
/** Where deck counts are read and written: the tables, or held for a chunk (`heldCounts`). */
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

/** Deck counts held in memory while many cards are recounted, then written in one go. */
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

/**
 * Recounts these cards (their tags changed), without replaying their reviews, and moves their
 * history to the topics their tags reach now.
 */
async function retag(tables: WriteTables, cards: readonly CardRow[]) {
  const rows = await tables.getMany(
    'schedules',
    cards.map((card) => card.id),
  )
  // Only the cards whose topics changed have their history read and moved, in one go.
  const moved: { card: CardRow; from: string[]; to: string[] }[] = []
  for (const [i, card] of cards.entries()) {
    const row = rows[i]
    if (!row) continue
    const counted = await recount(countsIn(tables), row.counted, countOf(card, row.state))
    const topics = topicPathsOf(card.tags)
    const retopiced = !samePaths(topics, row.topics)
    if (retopiced) moved.push({ card, from: row.topics, to: topics })
    if (counted !== row.counted || retopiced) {
      await tables.put('schedules', { ...row, counted, topics })
    }
  }
  const histories = await tables.whereMany(
    'reviews',
    'cardId',
    moved.map(({ card }) => card.id),
  )
  await changeTopicBuckets(
    tables,
    moved.flatMap(({ from, to }, i) => topicMoves(from, to, histories[i]!)),
  )
}

/** The bucket of `deckId` a review at `at` counts in, and an empty one to start it. */
function deckBucketKey(deckId: string, at: number) {
  const start = bucketStart(at)
  const id = `${deckId}:${start}`
  return { id, blank: { id, deckId, start, reviews: 0, durationMs: 0, counts: {} } }
}

/** A review added (`sign` 1) to its deck's bucket, or taken out of it (-1). */
interface DeckChange {
  deckId: string
  review: Omit<ReviewData, 'reviewId'>
  sign: 1 | -1
}

/**
 * The topic paths tags reach, each once, sorted: `a::b` reaches `a::b` and `a`. Anki's status
 * tags reach none.
 */
function topicPathsOf(tags: readonly string[]): string[] {
  return [...new Set(tags.filter((tag) => !isStatusTag(tag)).flatMap(topicLineage))].toSorted()
}

const samePaths = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((path, i) => path === b[i])

/** The bucket of `path` a review at `at` counts in, and an empty one to start it. */
function topicBucketKey(path: string, at: number) {
  const start = bucketStart(at)
  const id = `${start}:${path}`
  return { id, blank: { id, path, start, reviews: 0, durationMs: 0, counts: {} } }
}

/** A review added (`sign` 1) to the buckets of these topics, or taken out of them (-1). */
interface TopicChange {
  paths: readonly string[]
  review: Omit<ReviewData, 'reviewId'>
  sign: 1 | -1
}

/** Applies changes to buckets of `table`: each bucket read and written once, however many. */
async function changeBuckets<T extends 'deckBuckets' | 'topicBuckets'>(
  tables: WriteTables,
  table: T,
  keyed: readonly {
    key: { id: string; blank: Row<T> }
    review: Omit<ReviewData, 'reviewId'>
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

/**
 * The changes that move a card's history from the topics it reached (`from`) to those it reaches
 * now (`to`): only the paths that differ.
 */
function topicMoves(
  from: readonly string[],
  to: readonly string[],
  reviews: readonly Row<'reviews'>[],
  uncounted?: ReadonlySet<string>,
): TopicChange[] {
  const gone = from.filter((path) => !to.includes(path))
  const came = to.filter((path) => !from.includes(path))
  return reviews
    .filter((review) => !uncounted?.has(review.id))
    .flatMap((review) => [
      { paths: gone, review, sign: -1 as const },
      { paths: came, review, sign: 1 as const },
    ])
}

/**
 * Adds or removes reviews of a card in the buckets its history counts in: the deck and topics its
 * schedule row records (a review goes where the rest of the card's history is, and moves with it).
 */
async function bucketHistory(
  tables: WriteTables,
  where: Pick<ScheduleRow, 'deckId' | 'topics'>,
  reviews: readonly Omit<ReviewData, 'reviewId'>[],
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

/** Every card's schedule changes, for a recompute of many cards: one read, not one per card. */
async function allChanges(tables: ReadTables): Promise<Map<string, ScheduleChangeRow[]>> {
  const byCard = new Map<string, ScheduleChangeRow[]>()
  for (const change of await tables.all('scheduleChanges')) {
    const list = byCard.get(change.cardId)
    if (list) list.push(change)
    else byCard.set(change.cardId, [change])
  }
  return byCard
}

/**
 * Records each live deck's scheduler (`deckSchedulers`) and returns the decks whose scheduler
 * isn't the one recorded: a deck never recorded counts as changed. A deleted deck's record goes,
 * and so does that of a deck no longer there at all (its creation undone): a rebuild never makes
 * one, and a restored deck is recalculated.
 */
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

/**
 * After a change to decks, presets or the scheduler settings: recalculates the cards of the
 * decks whose scheduler it changed, and only those (a limit, an order or a preset with the
 * values a deck already had changes none). Found by comparing each deck's scheduler with the
 * one recorded, not from what the change was, so a change that came in through sync
 * recalculates exactly what differs here.
 */
async function rescheduleChanged(tables: WriteTables, run: WriteRun | undefined) {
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
  // Many cards: their changes in one read, not one each.
  const preloaded = cardIds.length >= REBUILD_BATCH ? await allChanges(tables) : undefined
  await reschedule(tables, cardIds, { preloaded, run })
}

const REBUILD_BATCH = 1000

/** A card's fields its schedule, its counts or its new-card order depend on (its tags aside). */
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

/**
 * Brings schedules, deck counts, every review bucket and the recorded schedulers in step with
 * these changes to synced rows, whatever order rows came in (sync brings each row's latest
 * version, so a card can arrive after its reviews):
 * - every review counts in `reviewBuckets`;
 * - a card's reviews count in its deck's and topics' buckets once the card is known here (it has a
 *   schedule row): a card seen for the first time brings its whole history in;
 * - a card's schedule is the replay of its reviews and schedule changes, with its deck's settings.
 * `retagged`: cards whose tags `derive` just copied from their note.
 */
export async function deriveSchedules(
  changes: readonly RowChange[],
  tables: WriteTables,
  retagged: ReadonlySet<string>,
  run?: WriteRun,
) {
  let inputsChanged = false
  const added = new Map<string, ReviewRow[]>()
  const removed = new Map<string, ReviewRow[]>()
  /** Cards whose schedule must be computed again. */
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

  // Every review counts in the global buckets, its card known or not.
  for (const reviews of removed.values()) {
    for (const review of reviews) await countGlobal(tables, review, -1)
  }
  await tallyAll(tables, 'reviewBuckets', [...added.values()].flat(), (review) => [
    globalBucketKey(review.at),
  ])

  if (inputsChanged) {
    contexts.delete(tables)
    await rescheduleChanged(tables, run)
  }

  // Reviews gone leave the buckets they counted in, before any history moves.
  const removedIds = [...removed.keys()]
  const removedRows = await tables.getMany('schedules', removedIds)
  for (const [i, cardId] of removedIds.entries()) {
    const row = removedRows[i]
    if (row) await bucketHistory(tables, row, removed.get(cardId)!, -1)
  }

  const ids = [...new Set([...touched, ...added.keys(), ...removed.keys(), ...retagged])]
  if (ids.length === 0) return
  const cards = await tables.getMany('cards', ids)
  const rows = await tables.getMany('schedules', ids)
  /** Cards seen for the first time: their whole history comes into the buckets. */
  const fresh: CardRow[] = []
  /** One review arriving on a known card, nothing else changing: the state takes one step. */
  const stepped: { card: CardRow; review: ReviewRow }[] = []
  const recomputed: CardRow[] = []
  const tagsOnly: CardRow[] = []
  for (const [i, cardId] of ids.entries()) {
    const card = cards[i]
    const row = rows[i]
    if (!card) {
      // A card that's gone altogether takes its history out of the buckets and the counts: what
      // was counted, not reviews arriving with its removal (a sync brings both at once).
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
    await reschedule(tables, [card.id], {
      arrived: { ...review },
      uncounted: new Set([review.id]),
    })
  }
  const uncounted = new Set(
    recomputed.flatMap((card) => (added.get(card.id) ?? []).map((review) => review.id)),
  )
  await reschedule(
    tables,
    recomputed.map((card) => card.id),
    { run, uncounted },
  )
  if (tagsOnly.length > 0) await retag(tables, tagsOnly)

  // New reviews of known cards, and every review of cards seen for the first time, go where the
  // card's history now counts.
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
  const counted = await tables.getMany('schedules', cardIds)
  const where = new Map(cardIds.map((cardId, i) => [cardId, counted[i]]))
  const known = arriving.filter((review) => where.get(review.cardId))
  await tallyAll(tables, 'deckBuckets', known, (review) => [
    deckBucketKey(where.get(review.cardId)!.deckId, review.at),
  ])
  await tallyAll(tables, 'topicBuckets', known, (review) =>
    where.get(review.cardId)!.topics.map((path) => topicBucketKey(path, review.at)),
  )
}

/**
 * A card removed altogether: its history leaves the buckets (but `uncounted`, reviews that came
 * with the removal and never counted), its count its deck, its schedule goes.
 */
async function forget(tables: WriteTables, row: ScheduleRow, uncounted: ReadonlySet<string>) {
  const counted = (await tables.where('reviews', 'cardId', row.id)).filter(
    (review) => !uncounted.has(review.id),
  )
  await bucketHistory(tables, row, counted, -1)
  await recount(countsIn(tables), row.counted, null)
  await tables.delete('schedules', row.id)
}

/**
 * Computes schedules, deck counts, every review bucket and the recorded schedulers again from
 * the synced tables (the derived tables start empty).
 */
export async function rebuildSchedules(
  tables: WriteTables,
  progress: (progress: RebuildProgress) => void,
) {
  const cards = await tables.all('cards')
  const deckOf = new Map(cards.map((card) => [card.id, card.deckId]))
  const topicsOf = new Map(cards.map((card) => [card.id, topicPathsOf(card.tags)]))
  const reviews = await tables.all('reviews')
  await tallyAll(tables, 'reviewBuckets', reviews, (review) => [globalBucketKey(review.at)])
  await tallyAll(tables, 'deckBuckets', reviews, (review) => {
    const deckId = deckOf.get(review.cardId)
    return deckId ? [deckBucketKey(deckId, review.at)] : []
  })
  await tallyAll(tables, 'topicBuckets', reviews, (review) =>
    (topicsOf.get(review.cardId) ?? []).map((path) => topicBucketKey(path, review.at)),
  )
  const ids = cards.map((card) => card.id)
  const changes = await allChanges(tables)
  // Each card's reviews from those in hand: read again a card's at a time, through the index,
  // they cost a phone most of a rebuild (17 s of a large download's, 8.5 of them reading).
  const reviewsOf = new Map<string, Row<'reviews'>[]>()
  for (const review of reviews) push(reviewsOf, review.cardId, review)
  for (let done = 0; done < ids.length; done += REBUILD_BATCH) {
    await reschedule(tables, ids.slice(done, done + REBUILD_BATCH), {
      preloaded: changes,
      reviews: reviewsOf,
    })
    progress({ done: Math.min(done + REBUILD_BATCH, ids.length), total: ids.length })
  }
  await recordSchedulers(tables, await readSchedulingInputs(tables))
}
