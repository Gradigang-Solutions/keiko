import { defineProjection } from './define.ts'

export const settingsProjection = defineProjection({
  name: 'settings',
  handles: ['SettingChanged'],
  async apply(event, tables) {
    await tables.put('settings', { id: event.data.key, value: event.data.value })
  },
})
