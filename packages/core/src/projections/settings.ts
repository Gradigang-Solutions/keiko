import { defineProjection } from './define.ts'

export const settingsProjection = defineProjection({
  name: 'settings',
  version: 1,
  tables: ['settings'],
  handles: ['SettingChanged'],
  async apply(event, tables) {
    await tables.put('settings', { id: event.data.key, value: event.data.value })
  },
})

export const shortcutsProjection = defineProjection({
  name: 'shortcuts',
  version: 1,
  tables: ['shortcuts'],
  handles: ['ShortcutChanged'],
  async apply(event, tables) {
    const { commandId, keys } = event.data
    if (keys === null) await tables.delete('shortcuts', commandId)
    else await tables.put('shortcuts', { id: commandId, keys })
  },
})
