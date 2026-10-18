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

function settingCommand(key: SettingKey): AnyCommand {
  const spec = specOf(key)
  const options = spec.input ? undefined : optionsOf(spec.schema)
  return defineCommand({
    id: `settings.${key}.set`,
    title: spec.title,
    schema: z.object({ value: spec.input ?? spec.schema }),
    writes: true,
    // What follows the person is proposed when the AI or MCP changes it; how this device looks and
    // behaves is never theirs to change.
    ai: spec.hidden || spec.scope === 'device' ? 'never' : 'propose',
    location: `Settings › ${sectionTitles[spec.section]}`,
    ...(options ? { options } : {}),
    ...(rangeOf(spec.input ?? spec.schema) ? { range: rangeOf(spec.input ?? spec.schema)! } : {}),
    async execute({ value }, ctx) {
      const previous = (await ctx.settings.get(key)) as JsonValue
      const next = (spec.apply ? spec.apply(previous, value) : value) as JsonValue
      if (sameJson(previous, next)) return
      await ctx.store.put(spec.scope === 'synced' ? 'settings' : 'deviceSettings', {
        id: key,
        value: next,
      })
    },
    ...(reschedulesSetting(key)
      ? {
          async reschedules({ value }: { value: unknown }, read: ReadTables) {
            const stored = await read.get('settings', key)
            const previous = (stored ? stored.value : spec.default) as JsonValue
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
