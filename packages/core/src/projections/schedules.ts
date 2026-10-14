import {
  byReplayOrder,
  createScheduler,
  crammedUntil,
  dueWithHold,
  replayReviews,
  sinceCreation,
} from '../scheduling/index.ts'
import type { ReviewData } from '../events/review.ts'
import {
  effectiveDeckSettings,
  MATURE_DAYS,
  SCHEDULER_DEFAULTS,
  schedulerParams,
  type SchedulerDefaults,
} from '../scheduling/study.ts'
import type { ScheduledReview, Scheduler } from '../scheduling/types.ts'
import { bucketStart, tallied } from './buckets.ts'
import { defineProjection } from './define.ts'
import {
  newOrderKey,
  type CardCount,
  type DeckRow,
  type CardRow,
  type PresetRow,
  type ReadTables,
  type ScheduleChangeRow,
  type ScheduleRow,
  type WriteTables,
} from './tables.ts'
import type { SchedulingState } from '../scheduling/types.ts'

/** The global settings a schedule depends on, and the default each falls back to. */
const schedulerSettings = {
  'review.scheduler': 'scheduler',
  'review.retention': 'desiredRetention',
  'review.learningSteps': 'learningSteps',
  'review.maxInterval': 'maxInterval',
  'general.dayStart': 'dayStart',
} as const satisfies Record<string, keyof SchedulerDefaults>

async function defaultsFrom(tables: ReadTables): Promise<SchedulerDefaults> {
  const defaults: Record<string, unknown> = { ...SCHEDULER_DEFAULTS }
  for (const [key, field] of Object.entries(schedulerSettings)) {
    const row = await tables.get('settings', key)
    if (row) defaults[field] = row.value
  }
  return defaults as unknown as SchedulerDefaults
}

/**
 * What schedules are computed with, read once per batch of events (a transaction, a rebase): the
 * decks, presets, global settings and each deck's scheduler. Dropped on a change to any of them
 * (see `settingsEvents`), and read again for a deck it doesn't know (made in the same batch).
 */
interface Context {
  decks: Map<string, DeckRow>
  presets: Map<string, PresetRow>
  defaults: SchedulerDefaults
  schedulers: Map<string, Scheduler>
}
const contexts = new WeakMap<WriteTables, Context>()

async function contextFor(tables: WriteTables, deckId: string): Promise<Context> {
  const known = contexts.get(tables)
  if (known?.decks.has(deckId)) return known
  const context = {
    decks: new Map((await tables.all('decks')).map((deck) => [deck.id, deck])),
    presets: new Map((await tables.all('presets')).map((preset) => [preset.id, preset])),
    defaults: await defaultsFrom(tables),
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

/** A review that arrived, as the schedules projection may extend a state with it. */
type Arrived = ScheduledReview & { hlc: string; index: number; id: string }

/**
 * Recomputes these cards' schedules from their reviews and schedule changes, in replay order, with
 * their decks' settings. `preloaded`: every card's changes, read once by a caller recomputing
 * every card. `arrived`: the review that changed the card; when it comes after everything the
 * card has (the usual case, and every review of an import), the state takes one step from it
 * instead of replaying the card's whole history, which would cost the square of its reviews.
 */
async function reschedule(
  tables: WriteTables,
  cardIds: readonly string[],
  preloaded?: ReadonlyMap<string, readonly ScheduleChangeRow[]>,
  arrived?: Arrived,
) {
  for (const cardId of cardIds) {
    const card = await tables.get('cards', cardId)
    if (!card) continue
    const context = await contextFor(tables, card.deckId)
    const scheduler = schedulerOf(context, card.deckId)
    const before = await tables.get('schedules', cardId)
    // A card's history counts in the deck it's in now: moving it (or making it again elsewhere)
    // moves its reviews' buckets.
    if (before && before.deckId !== card.deckId) {
      for (const review of await tables.where('reviews', 'cardId', cardId)) {
        await addToDeckBucket(tables, before.deckId, review, -1)
        await addToDeckBucket(tables, card.deckId, review, 1)
      }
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
      const history = await tables.where('reviews', 'cardId', cardId)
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
            : await tables.where('scheduleChanges', 'cardId', cardId)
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
    await tables.put('schedules', {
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
      counted: await recount(tables, before?.counted ?? null, countOf(card, state)),
    })
  }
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
async function recount(
  tables: WriteTables,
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

async function addCount(tables: WriteTables, count: CardCount, sign: 1 | -1) {
  const row = (await tables.get('deckCounts', count.deckId)) ?? {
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
  if (next.cards === 0) await tables.delete('deckCounts', row.id)
  else await tables.put('deckCounts', next)
}

/** Recounts these cards (their tags changed), without replaying their reviews. */
async function retag(tables: WriteTables, cards: readonly CardRow[]) {
  for (const card of cards) {
    const row = await tables.get('schedules', card.id)
    if (!row) continue
    const counted = await recount(tables, row.counted, countOf(card, row.state))
    if (counted !== row.counted) await tables.put('schedules', { ...row, counted })
  }
}

/** Adds (`sign` 1) or removes (-1) one review in its deck's bucket. */
async function addToDeckBucket(
  tables: WriteTables,
  deckId: string,
  review: Omit<ReviewData, 'reviewId'>,
  sign: 1 | -1,
) {
  const start = bucketStart(review.at)
  const id = `${deckId}:${start}`
  const row = (await tables.get('deckBuckets', id)) ?? {
    id,
    deckId,
    start,
    reviews: 0,
    durationMs: 0,
    counts: {},
  }
  const next = tallied(row, review, sign)
  if (next) await tables.put('deckBuckets', next)
  else await tables.delete('deckBuckets', id)
}

/** Adds or removes reviews of a card in its deck's buckets (none for a card never made). */
async function bucketReviews(
  tables: WriteTables,
  cardId: string,
  reviews: readonly Omit<ReviewData, 'reviewId'>[],
  sign: 1 | -1,
) {
  const card = await tables.get('cards', cardId)
  if (!card) return
  for (const review of reviews) await addToDeckBucket(tables, card.deckId, review, sign)
}

/** A deck and every deck below it (their settings may inherit from it). */
function subtree(decks: readonly DeckRow[], deckId: string): string[] {
  const ids = [deckId]
  for (let i = 0; i < ids.length; i++) {
    for (const deck of decks) if (deck.parentId === ids[i]) ids.push(deck.id)
  }
  return ids
}

/** Every card's schedule changes, for a recompute of all cards: one read, not one per card. */
async function allChanges(tables: ReadTables): Promise<Map<string, ScheduleChangeRow[]>> {
  const byCard = new Map<string, ScheduleChangeRow[]>()
  for (const change of await tables.all('scheduleChanges')) {
    const list = byCard.get(change.cardId)
    if (list) list.push(change)
    else byCard.set(change.cardId, [change])
  }
  return byCard
}

async function cardsIn(tables: ReadTables, deckId: string): Promise<string[]> {
  const ids: string[] = []
  for (const id of subtree(await tables.all('decks'), deckId)) {
    for (const card of await tables.where('cards', 'deckId', id)) ids.push(card.id)
  }
  return ids
}

/** The cards of every deck using a preset, with the subdecks that inherit from them. */
async function cardsUsing(tables: ReadTables, presetId: string): Promise<string[]> {
  const ids = new Set<string>()
  for (const deck of await tables.all('decks')) {
    if (deck.presetId !== presetId) continue
    for (const id of await cardsIn(tables, deck.id)) ids.add(id)
  }
  return [...ids]
}

const REBUILD_BATCH = 1000

/** Events that change what schedules are computed with (`contextFor`). */
const settingsEvents = new Set<string>([
  'DeckCreated',
  'DeckDeleted',
  'DeckSettingsUpdated',
  'DeckPresetSet',
  'DeckMoved',
  'DeckRestored',
  'PresetCreated',
  'PresetSettingsUpdated',
  'PresetDeleted',
  'PresetRestored',
  'SettingChanged',
])

/**
 * Each card's schedule (`schedules`), kept as reviews and settings change: the replay of its
 * reviews through its deck's scheduler. Runs after the projections it reads. A change to a
 * deck's or the global scheduler settings recomputes every card it affects, in the same
 * transaction: heavy, but rare. Changing the scheduler code, ts-fsrs included, means bumping
 * `version`: devices then recompute every card from the cards and reviews tables, without
 * replaying the log.
 */
export const schedulesProjection = defineProjection({
  name: 'schedules',
  version: 9,
  tables: ['schedules', 'deckCounts', 'deckBuckets'],
  handles: [
    'CardCreated',
    'CardRestored',
    'CardDeleted',
    'CardSuspended',
    'CardBuried',
    'CardMoved',
    'ReviewRecorded',
    'ReviewUndone',
    'ScheduleChanged',
    'ScheduleChangeUndone',
    'ImportedHistoryRemoved',
    'DeckSettingsUpdated',
    'DeckPresetSet',
    'DeckMoved',
    'DeckRestored',
    'PresetCreated',
    'PresetSettingsUpdated',
    'PresetDeleted',
    'PresetRestored',
    'SettingChanged',
    // Only to count the cards' tags (`deckCounts`).
    'NoteTagsChanged',
    // Only to drop the settings read for this batch (`contextFor`).
    'DeckCreated',
    'DeckDeleted',
  ],
  async apply(event, tables) {
    if (settingsEvents.has(event.type)) contexts.delete(tables)
    switch (event.type) {
      case 'DeckCreated':
      case 'DeckDeleted':
        return
      case 'NoteTagsChanged':
        return retag(tables, await tables.where('cards', 'noteId', event.entity.id))
      case 'ReviewUndone':
        await bucketReviews(tables, event.entity.id, [event.data.review], -1)
        return reschedule(tables, [event.entity.id])
      case 'ImportedHistoryRemoved':
        await bucketReviews(tables, event.entity.id, event.data.reviews, -1)
        return reschedule(tables, [event.entity.id])
      case 'ReviewRecorded':
        await bucketReviews(tables, event.entity.id, [event.data], 1)
        return reschedule(tables, [event.entity.id], undefined, {
          ...event.data,
          id: event.data.reviewId,
          hlc: event.meta.hlc,
          index: event.meta.index,
        })
      case 'DeckSettingsUpdated':
      case 'DeckPresetSet':
      case 'DeckMoved':
      case 'DeckRestored':
        return reschedule(tables, await cardsIn(tables, event.entity.id))
      // Created too: decks keep a deleted preset's id, so one made again under it applies to them.
      case 'PresetCreated':
      case 'PresetSettingsUpdated':
      case 'PresetDeleted':
      case 'PresetRestored':
        return reschedule(tables, await cardsUsing(tables, event.entity.id))
      case 'SettingChanged':
        if (!Object.hasOwn(schedulerSettings, event.data.key)) return
        return reschedule(
          tables,
          (await tables.all('cards')).map((card) => card.id),
          await allChanges(tables),
        )
      default:
        return reschedule(tables, [event.entity.id])
    }
  },
  async rebuild(tables, progress) {
    const cards = await tables.all('cards')
    const deckOf = new Map(cards.map((card) => [card.id, card.deckId]))
    for (const review of await tables.all('reviews')) {
      const deckId = deckOf.get(review.cardId)
      if (deckId) await addToDeckBucket(tables, deckId, review, 1)
    }
    const ids = cards.map((card) => card.id)
    const changes = await allChanges(tables)
    for (let done = 0; done < ids.length; done += REBUILD_BATCH) {
      await reschedule(tables, ids.slice(done, done + REBUILD_BATCH), changes)
      progress({ done: Math.min(done + REBUILD_BATCH, ids.length), total: ids.length })
    }
  },
})
