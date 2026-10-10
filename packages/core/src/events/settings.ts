import { z } from 'zod'
import { defineEvent } from './define.ts'

/** A setting got a new value. `entity.id` is the setting key, e.g. `appearance.theme`. */
export const SettingChanged = defineEvent({
  type: 'SettingChanged',
  entity: 'setting',
  schema: z.object({
    key: z.string().min(1),
    value: z.json(),
  }),
})
