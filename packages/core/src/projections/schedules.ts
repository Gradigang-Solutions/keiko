import { createScheduler, replayReviews, sinceCreation } from '../scheduling/index.ts'
import {
  effectiveDeckSettings,
  SCHEDULER_DEFAULTS,
  schedulerParams,
  type SchedulerDefaults,
} from '../scheduling/study.ts'
import type { Scheduler } from '../scheduling/types.ts'
import { defineProjection } from './define.ts'
import {
  newOrderKey,
  type DeckRow,
  type ReadTables,
  type ScheduleChangeRow,
  type WriteTables,
} from './tables.ts'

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
 * Recomputes these cards' schedules from their reviews and schedule changes, in replay order, with
 * their decks' settings. `preloaded`: every card's changes, read once by a caller recomputing all
 * cards in batches.
 */
async function reschedule(
  tables: WriteTables,
  cardIds: readonly string[],
  preloaded?: ReadonlyMap<string, readonly ScheduleChangeRow[]>,
) {
  const decks = new Map((await tables.all('decks')).map((deck) => [deck.id, deck]))
  const presets = new Map((await tables.all('presets')).map((preset) => [preset.id, preset]))
  const defaults = await defaultsFrom(tables)
  const schedulers = new Map<string, Scheduler>()
  // Schedule changes are few: for many cards (a deck's, a preset's), one read of them all rather
  // than one per card; for a few, each card's.
  const changesByCard =
    preloaded ?? (cardIds.length > MANY_CARDS ? await allChanges(tables) : undefined)
  for (const cardId of cardIds) {
    const card = await tables.get('cards', cardId)
    if (!card) continue
    let scheduler = schedulers.get(card.deckId)
    if (!scheduler) {
      scheduler = createScheduler(
        schedulerParams(
          effectiveDeckSettings(decks, card.deckId, defaults, presets),
          defaults.dayStart,
        ),
      )
      schedulers.set(card.deckId, scheduler)
    }
    // A card made again starts new: only reviews after its creation count. Replaying them all
    // (not applying the newest on top) is what makes a late-arriving older review land right.
    const reviews = (await tables.where('reviews', 'cardId', cardId)).filter((review) =>
      sinceCreation(card, review),
    )
    const changes = (
      changesByCard
        ? (changesByCard.get(cardId) ?? [])
        : await tables.where('scheduleChanges', 'cardId', cardId)
    ).filter((change) => sinceCreation(card, change))
    const state = replayReviews(scheduler, reviews, changes)
    // Only cards that can be studied are in the due and new-card indexes: a suspended or
    // deleted card is never read (and discarded) by the queue.
    const active = !card.deleted && !card.suspended
    await tables.put('schedules', {
      id: cardId,
      deckId: card.deckId,
      state,
      due: active && state ? state.due : null,
      reviewDue: active && state?.state === 'review' ? state.due : null,
      learningDue: active && state && state.state !== 'review' ? state.due : null,
      newOrder: active && !state ? newOrderKey(card.createdHlc, card.createdPosition) : null,
    })
  }
}

/** A deck and every deck below it (their settings may inherit from it). */
function subtree(decks: readonly DeckRow[], deckId: string): string[] {
  const ids = [deckId]
  for (let i = 0; i < ids.length; i++) {
    for (const deck of decks) if (deck.parentId === ids[i]) ids.push(deck.id)
  }
  return ids
}

const MANY_CARDS = 100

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
  version: 6,
  tables: ['schedules'],
  handles: [
    'CardCreated',
    'CardRestored',
    'CardDeleted',
    'CardSuspended',
    'CardMoved',
    'ReviewRecorded',
    'ReviewUndone',
    'ScheduleChanged',
    'ScheduleChangeUndone',
    'DeckSettingsUpdated',
    'DeckPresetSet',
    'DeckMoved',
    'DeckRestored',
    'PresetCreated',
    'PresetSettingsUpdated',
    'PresetDeleted',
    'PresetRestored',
    'SettingChanged',
  ],
  async apply(event, tables) {
    switch (event.type) {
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
        )
      default:
        return reschedule(tables, [event.entity.id])
    }
  },
  async rebuild(tables, progress) {
    const ids = (await tables.all('cards')).map((card) => card.id)
    const changes = await allChanges(tables)
    for (let done = 0; done < ids.length; done += REBUILD_BATCH) {
      await reschedule(tables, ids.slice(done, done + REBUILD_BATCH), changes)
      progress({ done: Math.min(done + REBUILD_BATCH, ids.length), total: ids.length })
    }
  },
})
