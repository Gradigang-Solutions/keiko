import { reschedulesSetting, sameJson, type JsonValue, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type AnyCommand } from '../define.ts'
import {
  sectionTitles,
  settingKeys,
  specOf,
  type SettingInput,
  type SettingKey,
} from './catalog.ts'

function optionsOf(schema: z.ZodType): JsonValue[] | undefined {
  if (schema instanceof z.ZodEnum) return [...schema.options] as JsonValue[]
  if (schema instanceof z.ZodBoolean) return [true, false]
  return undefined
}

/** A number setting's bounds, from its schema. */
function rangeOf(schema: z.ZodType): { min: number; max: number } | undefined {
  if (!(schema instanceof z.ZodNumber)) return undefined
  const { minValue: min, maxValue: max } = schema
  return min !== null && max !== null && Number.isFinite(min) && Number.isFinite(max)
    ? { min, max }
    : undefined
}

/** The command that sets a setting: every interface that changes one runs it. */
export const settingCommandId = <K extends SettingKey>(key: K): `settings.${K}.set` =>
  `settings.${key}.set`

function settingCommand(key: SettingKey): AnyCommand {
  const spec = specOf(key)
  const options = spec.input ? undefined : optionsOf(spec.schema)
  return defineCommand({
    id: settingCommandId(key),
    title: spec.title,
    schema: z.object({ value: spec.input ?? spec.schema }),
    writes: true,
    // Proposed when the AI or MCP changes it, as every change of theirs is.
    ai: spec.hidden ? 'never' : 'propose',
    impact: { kind: 'setting' },
    location: `Settings › ${sectionTitles[spec.section]}`,
    setting: { key, section: spec.section, ...(spec.unit ? { unit: spec.unit } : {}) },
    ...(spec.effects ? { effects: spec.effects } : {}),
    // The AI's settings are set on its own page, with its providers and models.
    ...(spec.palette === false || spec.section === 'ai' ? { palette: { listed: false } } : {}),
    ...(options ? { options } : {}),
    ...(rangeOf(spec.input ?? spec.schema) ? { range: rangeOf(spec.input ?? spec.schema)! } : {}),
    async execute({ value }, ctx) {
      const previous = (await ctx.settings.get(key)) as JsonValue
      const next = (spec.apply ? spec.apply(previous, value) : value) as JsonValue
      // Against what's stored, not the effective value: a stored value that's invalid (it reads
      // as the default) is replaced even by the default.
      const table = spec.scope === 'synced' ? 'settings' : 'deviceSettings'
      const stored = await ctx.store.get(table, key)
      if (sameJson(stored ? (stored.value as JsonValue) : (spec.default as JsonValue), next)) return
      await ctx.store.put(table, {
        id: key,
        value: next,
      })
    },
    ...(reschedulesSetting(key)
      ? {
          async reschedules({ value }: { value: unknown }, read: ReadTables) {
            const stored = await read.get('settings', key)
            const parsed = stored ? spec.schema.safeParse(stored.value) : undefined
            const previous = (parsed?.success ? parsed.data : spec.default) as JsonValue
            const next = (spec.apply ? spec.apply(previous, value) : value) as JsonValue
            return { settings: { [key]: next } }
          },
        }
      : {}),
    value: async (ctx) => (await ctx.settings.get(key)) as JsonValue,
  })
}

export const settingsCommands: readonly AnyCommand[] = settingKeys.map(settingCommand)

export type SettingsCommandMap = {
  [K in SettingKey as `settings.${K}.set`]: { params: { value: SettingInput<K> }; result: void }
}
