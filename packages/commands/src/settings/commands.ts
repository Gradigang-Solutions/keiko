import { reschedulesSetting, sameJson, type JsonValue, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type AnyCommand, type Flag } from '../define.ts'
import { revertEvents } from '../undo.ts'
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
  const flags: Flag[] = [spec.scope === 'synced' ? 'S' : 'L', 'U']
  if (spec.hidden) flags.push('H')
  if (spec.proposed) flags.push('P')
  const options = spec.input
    ? undefined
    : ((spec.options as JsonValue[] | undefined) ?? optionsOf(spec.schema))
  return defineCommand({
    id: `settings.${key}.set`,
    title: spec.title,
    schema: z.object({ value: spec.input ?? spec.schema }),
    flags,
    location: `Settings › ${sectionTitles[spec.section]}`,
    ...(options ? { options } : {}),
    ...(rangeOf(spec.input ?? spec.schema) ? { range: rangeOf(spec.input ?? spec.schema)! } : {}),
    async execute({ value }, ctx) {
      const previous = (await ctx.settings.get(key)) as JsonValue
      const next = (spec.apply ? spec.apply(previous, value) : value) as JsonValue
      if (sameJson(previous, next)) return
      await ctx.store.emit('SettingChanged', key, { key, value: next, previous })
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
    undo: async (_params, _result, ctx, run) => revertEvents(ctx, run),
    value: async (ctx) => (await ctx.settings.get(key)) as JsonValue,
  })
}

export const settingsCommands: readonly AnyCommand[] = settingKeys.map(settingCommand)

export type SettingsCommandMap = {
  [K in SettingKey as `settings.${K}.set`]: { params: { value: SettingInput<K> }; result: void }
}
