import type { JsonValue } from '../json.ts'
import type { DeckRow, PresetRow, ReadTables } from '../projections/tables.ts'
import {
  effectiveDeckSettings,
  SCHEDULER_DEFAULTS,
  schedulerParams,
  type SchedulerDefaults,
} from './study.ts'

/** The global settings a schedule depends on, and the default each falls back to. */
export const schedulerSettings = {
  'review.scheduler': 'scheduler',
  'review.retention': 'desiredRetention',
  'review.learningSteps': 'learningSteps',
  'review.maxInterval': 'maxInterval',
  'general.dayStart': 'dayStart',
} as const satisfies Record<string, keyof SchedulerDefaults>

/** Whether changing this global setting recomputes schedules. */
export const reschedulesSetting = (key: string) => Object.hasOwn(schedulerSettings, key)

/** The global scheduler settings as stored, each falling back to its default. */
export async function schedulerDefaults(tables: ReadTables): Promise<SchedulerDefaults> {
  const defaults: Record<string, unknown> = { ...SCHEDULER_DEFAULTS }
  for (const [key, field] of Object.entries(schedulerSettings)) {
    const row = await tables.get('settings', key)
    if (row) defaults[field] = row.value
  }
  return defaults as unknown as SchedulerDefaults
}

/** What every deck's scheduler is built from. */
export interface SchedulingInputs {
  decks: ReadonlyMap<string, DeckRow>
  presets: ReadonlyMap<string, PresetRow>
  defaults: SchedulerDefaults
}

export async function readSchedulingInputs(tables: ReadTables): Promise<SchedulingInputs> {
  return {
    decks: new Map((await tables.all('decks')).map((deck) => [deck.id, deck])),
    presets: new Map((await tables.all('presets')).map((preset) => [preset.id, preset])),
    defaults: await schedulerDefaults(tables),
  }
}

/**
 * A change to what schedules are computed with, as it would leave the rows: decks and presets
 * as they'd be, global settings (by key) with their new values.
 */
export interface SchedulingChange {
  decks?: readonly DeckRow[]
  presets?: readonly PresetRow[]
  settings?: Readonly<Record<string, JsonValue>>
}

function applyChange(inputs: SchedulingInputs, change: SchedulingChange): SchedulingInputs {
  const decks = new Map(inputs.decks)
  for (const deck of change.decks ?? []) decks.set(deck.id, deck)
  const presets = new Map(inputs.presets)
  for (const preset of change.presets ?? []) presets.set(preset.id, preset)
  const defaults: Record<string, unknown> = { ...inputs.defaults }
  for (const [key, value] of Object.entries(change.settings ?? {})) {
    if (reschedulesSetting(key))
      defaults[schedulerSettings[key as keyof typeof schedulerSettings]] = value
  }
  return { decks, presets, defaults: defaults as unknown as SchedulerDefaults }
}

/** A deck's scheduler, as a key: two decks with the same key schedule the same way. */
export function schedulerKey({ decks, presets, defaults }: SchedulingInputs, deckId: string) {
  return JSON.stringify(
    schedulerParams(effectiveDeckSettings(decks, deckId, defaults, presets), defaults.dayStart),
  )
}

/**
 * The live decks whose scheduler the change would make different: their cards' schedules are
 * what it recalculates.
 */
export function decksRescheduled(inputs: SchedulingInputs, change: SchedulingChange): string[] {
  const after = applyChange(inputs, change)
  return [...after.decks.values()]
    .filter(
      (deck) => !deck.deleted && schedulerKey(inputs, deck.id) !== schedulerKey(after, deck.id),
    )
    .map((deck) => deck.id)
}
