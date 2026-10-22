import { settingSpecs, type SettingKey, type SettingValue } from '@keiko/commands'
import { useQuery } from './useQuery'

export const settingDefault = <K extends SettingKey>(key: K): SettingValue<K> =>
  settingSpecs[key].default as SettingValue<K>

export function useSettingValue<K extends SettingKey>(key: K): SettingValue<K> | undefined {
  const all = useQuery('settings.get', {}, [], true)
  return all?.[key] as SettingValue<K> | undefined
}
