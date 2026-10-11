import { createScheduler, replayReviews } from '../scheduling/index.ts'
import {
  effectiveDeckSettings,
  SCHEDULER_DEFAULTS,
  schedulerParams,
  type SchedulerDefaults,
} from '../scheduling/study.ts'
import type { Scheduler } from '../scheduling/types.ts'
import { defineProjection } from './define.ts'
import type { DeckRow, ReadTables, WriteTables } from './tables.ts'

/** The global settings a schedule depends on, and the default each falls back to. */
const schedulerSettings = {
  'review.scheduler': 'scheduler',
  'review.retention': 'desiredRetention',
  'review.learningSteps': 'learningSteps',
  'review.maxInterval': 'maxInterval',
} as const satisfies Record<string, keyof SchedulerDefaults>

async function defaultsFrom(tables: ReadTables): Promise<SchedulerDefaults> {
  const defaults: Record<string, unknown> = { ...SCHEDULER_DEFAULTS }
  for (const [key, field] of Object.entries(schedulerSettings)) {
    const row = await tables.get('settings', key)
    if (row) defaults[field] = row.value
  }
  return defaults as unknown as SchedulerDefaults
}

/** Recomputes these cards' schedules from their reviews, in HLC order, with their decks' settings. */
async function reschedule(tables: WriteTables, cardIds: Iterable<string>) {
  const decks = new Map((await tables.all('decks')).map((deck) => [deck.id, deck]))
  const defaults = await defaultsFrom(tables)
  const schedulers = new Map<string, Scheduler>()
  for (const cardId of cardIds) {
    const card = await tables.get('cards', cardId)
    if (!card) continue
    let scheduler = schedulers.get(card.deckId)
    if (!scheduler) {
      scheduler = createScheduler(
        schedulerParams(effectiveDeckSettings(decks, card.deckId, defaults)),
      )
      schedulers.set(card.deckId, scheduler)
    }
    // A card made again starts new: only reviews after its creation count. Replaying them all
    // (not applying the newest on top) is what makes a late-arriving older review land right.
    const reviews = (await tables.where('reviews', 'cardId', cardId)).filter(
      (review) => review.hlc > card.createdHlc,
    )
    const state = replayReviews(scheduler, reviews)
    await tables.put('schedules', {
      id: cardId,
      state,
      due: state && state.state !== 'new' ? state.due : null,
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

async function cardsIn(tables: ReadTables, deckId: string): Promise<string[]> {
  const ids: string[] = []
  for (const id of subtree(await tables.all('decks'), deckId)) {
    for (const card of await tables.where('cards', 'deckId', id)) ids.push(card.id)
  }
  return ids
}

/**
 * Each card's schedule (`schedules`), kept as reviews and settings change: the replay of its
 * reviews through its deck's scheduler. Runs after the projections it reads. A change to a
 * deck's or the global scheduler settings recomputes every card it affects, in the same
 * transaction: heavy, but rare. Changing the scheduler code means bumping `PROJECTION_VERSION`.
 */
export const schedulesProjection = defineProjection({
  name: 'schedules',
  handles: [
    'CardCreated',
    'CardRestored',
    'CardMoved',
    'ReviewRecorded',
    'ReviewUndone',
    'DeckSettingsUpdated',
    'DeckMoved',
    'DeckRestored',
    'SettingChanged',
  ],
  async apply(event, tables) {
    switch (event.type) {
      case 'DeckSettingsUpdated':
      case 'DeckMoved':
      case 'DeckRestored':
        return reschedule(tables, await cardsIn(tables, event.entity.id))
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
})
