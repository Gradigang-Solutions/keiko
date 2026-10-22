import type { JsonValue } from '@keiko/core'
import { z } from 'zod'
import { defineQuery } from '../define.ts'
import { settingKeys, specOf } from './catalog.ts'

const settingsGet = defineQuery({
  id: 'settings.get',
  title: 'Settings',
  schema: z.object({
    section: z
      .enum(['general', 'review', 'ai', 'connectedApps', 'appearance', 'sync', 'backup'])
      .optional(),
  }),
  async run({ section }, ctx) {
    const values: Record<string, JsonValue> = {}
    for (const key of settingKeys) {
      if (section && specOf(key).section !== section) continue
      values[key] = (await ctx.settings.get(key)) as JsonValue
    }
    return values
  },
})

export const queries = [settingsGet] as const
