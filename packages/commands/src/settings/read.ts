import type { JsonValue, ReadTables } from '@keiko/core'
import { specOf, type SettingKey, type SettingValue } from './catalog.ts'

export interface SettingsReader {
  /** Effective value: the stored one if valid, otherwise the default. */
  get<K extends SettingKey>(key: K): Promise<SettingValue<K>>
}

/** Reads synced settings from `synced` and device settings from `local`. */
export function createSettingsReader(synced: ReadTables, local: ReadTables): SettingsReader {
  return {
    async get(key) {
      const spec = specOf(key)
      const row = await (spec.scope === 'synced' ? synced : local).get('settings', key)
      const parsed = row ? spec.schema.safeParse(row.value) : undefined
      return (parsed?.success ? parsed.data : spec.default) as SettingValue<typeof key>
    },
  }
}

export function sameValue(a: JsonValue, b: JsonValue): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
