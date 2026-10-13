import { sameJson, type JsonValue } from '@keiko/core'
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
    async execute({ value }, ctx) {
      const previous = (await ctx.settings.get(key)) as JsonValue
      const next = (spec.apply ? spec.apply(previous, value) : value) as JsonValue
      if (sameJson(previous, next)) return
      await ctx.store.emit('SettingChanged', key, { key, value: next, previous })
    },
    undo: async (_params, _result, ctx, run) => revertEvents(ctx, run),
    value: async (ctx) => (await ctx.settings.get(key)) as JsonValue,
  })
}

export const settingsCommands: readonly AnyCommand[] = settingKeys.map(settingCommand)

export type SettingsCommandMap = {
  [K in SettingKey as `settings.${K}.set`]: { params: { value: SettingInput<K> }; result: void }
}
