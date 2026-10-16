import type { ReadTables } from '@keiko/core'
import { specOf, type SettingKey, type SettingValue } from './catalog.ts'

export interface SettingsReader {
  /** Effective value: the stored one if valid, otherwise the default. */
  get<K extends SettingKey>(key: K): Promise<SettingValue<K>>
  /** Effective values of `keys`, read at once (one read per table). */
  getMany<K extends SettingKey>(keys: readonly K[]): Promise<{ [P in K]: SettingValue<P> }>
}

/** A setting's effective value from its row: the stored one if valid, otherwise the default. */
function valueOf(key: SettingKey, row: { value: unknown } | undefined) {
  const spec = specOf(key)
  const parsed = row ? spec.schema.safeParse(row.value) : undefined
  return parsed?.success ? parsed.data : spec.default
}

/** Where a setting is kept: account-wide ones sync, the device's own don't. */
const tableOf = (key: SettingKey) =>
  specOf(key).scope === 'synced' ? ('settings' as const) : ('deviceSettings' as const)

/** Reads settings from the library's tables. */
export function createSettingsReader(store: ReadTables): SettingsReader {
  return {
    async get(key) {
      return valueOf(key, await store.get(tableOf(key), key)) as SettingValue<typeof key>
    },
    async getMany(keys) {
      const values: Record<string, unknown> = {}
      for (const table of ['settings', 'deviceSettings'] as const) {
        const own = keys.filter((key) => tableOf(key) === table)
        if (own.length === 0) continue
        const rows = await store.getMany(table, own)
        own.forEach((key, i) => (values[key] = valueOf(key, rows[i])))
      }
      return values as never
    },
  }
}
