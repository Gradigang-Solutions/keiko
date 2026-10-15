import type { ReadTables } from '@keiko/core'
import { specOf, type SettingKey, type SettingValue } from './catalog.ts'

export interface SettingsReader {
  /** Effective value: the stored one if valid, otherwise the default. */
  get<K extends SettingKey>(key: K): Promise<SettingValue<K>>
  /** Effective values of `keys`, read at once (one read per store). */
  getMany<K extends SettingKey>(keys: readonly K[]): Promise<{ [P in K]: SettingValue<P> }>
}

/** A setting's effective value from its row: the stored one if valid, otherwise the default. */
function valueOf(key: SettingKey, row: { value: unknown } | undefined) {
  const spec = specOf(key)
  const parsed = row ? spec.schema.safeParse(row.value) : undefined
  return parsed?.success ? parsed.data : spec.default
}

/** Reads synced settings from `synced` and device settings from `local`. */
export function createSettingsReader(synced: ReadTables, local: ReadTables): SettingsReader {
  return {
    async get(key) {
      const store = specOf(key).scope === 'synced' ? synced : local
      return valueOf(key, await store.get('settings', key)) as SettingValue<typeof key>
    },
    async getMany(keys) {
      const values: Record<string, unknown> = {}
      for (const [scope, store] of [
        ['synced', synced],
        ['local', local],
      ] as const) {
        const own = keys.filter((key) => specOf(key).scope === scope)
        if (own.length === 0) continue
        const rows = await store.getMany('settings', own)
        own.forEach((key, i) => (values[key] = valueOf(key, rows[i])))
      }
      return values as never
    },
  }
}
