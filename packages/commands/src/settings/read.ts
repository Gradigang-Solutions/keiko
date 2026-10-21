import type { ReadTables } from '@keiko/core'
import { specOf, type SettingKey, type SettingValue } from './catalog.ts'

export interface SettingsReader {
  /** The stored value if valid, otherwise the default. */
  get<K extends SettingKey>(key: K): Promise<SettingValue<K>>
  getMany<K extends SettingKey>(keys: readonly K[]): Promise<{ [P in K]: SettingValue<P> }>
}

function valueOf(key: SettingKey, row: { value: unknown } | undefined) {
  const spec = specOf(key)
  const parsed = row ? spec.schema.safeParse(row.value) : undefined
  return parsed?.success ? parsed.data : spec.default
}

const tableOf = (key: SettingKey) =>
  specOf(key).scope === 'synced' ? ('settings' as const) : ('deviceSettings' as const)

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
