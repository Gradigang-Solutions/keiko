import { z } from 'zod'
import { defineEvent } from './define.ts'

/**
 * A setting got a new value. `entity.id` is the setting key, e.g. `appearance.theme`.
 * `previous` is the effective value before the change (the default if it was never set): undo
 * restores it and the sync summary shows it as "before".
 */
export const SettingChanged = defineEvent({
  type: 'SettingChanged',
  entity: 'setting',
  schema: z.object({
    key: z.string().min(1),
    value: z.json(),
    previous: z.json(),
  }),
})

/**
 * A command got a custom shortcut, or went back to its default (`keys: null`).
 * `entity.id` is the command id. `previous` is the custom binding before the change.
 */
export const ShortcutChanged = defineEvent({
  type: 'ShortcutChanged',
  entity: 'shortcut',
  schema: z.object({
    commandId: z.string().min(1),
    keys: z.string().min(1).nullable(),
    previous: z.string().min(1).nullable(),
  }),
})
