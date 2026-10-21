import { z } from 'zod'
import { withoutDeckCycles } from '../domain/decks.ts'
import { quarterHourOf } from '../domain/time.ts'
import type { JsonValue } from '../json.ts'
import type { DeckRow, PresetRow, ReadTables } from '../tables.ts'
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

/**
 * What a stored global scheduler setting must be to count: anything else reads as its default,
 * here as in the settings catalog, which takes these schemas.
 */
export const schedulerSettingSchemas = {
  'review.scheduler': z.enum(['fsrs', 'sm2']),
  'review.retention': z.number().min(0.7).max(0.99),
  'review.learningSteps': z
    .array(z.string().regex(/^[1-9]\d*[mhd]$/, 'Expected a step like 1m, 6h or 2d'))
    .min(1),
  'review.maxInterval': z.number().int().min(1).max(36500),
  // Read on the quarter hour at or before it: a time stored before day starts were quarter hours
  // (04:10, from an older app too) counts as 04:00, as study days and stats count it.
  'general.dayStart': z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a time as HH:MM')
    .transform(quarterHourOf),
} as const satisfies Record<keyof typeof schedulerSettings, z.ZodType>

/** Whether changing this global setting recomputes schedules. */
export const reschedulesSetting = (key: string) => Object.hasOwn(schedulerSettings, key)

/**
 * The global scheduler settings as stored, each falling back to its default when unset or
 * invalid (as the settings read them).
 */
export async function schedulerDefaults(tables: ReadTables): Promise<SchedulerDefaults> {
  const defaults: Record<string, unknown> = { ...SCHEDULER_DEFAULTS }
  for (const [key, field] of Object.entries(schedulerSettings)) {
    const row = await tables.get('settings', key)
    const parsed = row
      ? schedulerSettingSchemas[key as keyof typeof schedulerSettings].safeParse(row.value)
      : undefined
    if (parsed?.success) defaults[field] = parsed.data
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
    decks: new Map(withoutDeckCycles(await tables.all('decks')).map((deck) => [deck.id, deck])),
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
