import {
  type CommandMap,
  settingCommandId,
  type SettingKey,
  type SettingValue,
} from '@keiko/commands'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useSettingValue } from '@/lib/read'
import { useLongChanges } from '../LongChange'

type SettingParams<K extends SettingKey> = CommandMap[`settings.${K}.set`]['params']

/** A setting's value, and a setter that runs its command (with progress when it's long). */
export function useSetting<K extends SettingKey>(
  key: K,
): [SettingValue<K> | undefined, (value: SettingParams<K>['value']) => void] {
  const t = useT()
  const long = useLongChanges()
  const value = useSettingValue(key)
  const set = (next: SettingParams<K>['value']) => {
    long
      .run(settingCommandId(key), { value: next })
      .catch((error: unknown) => reportFailure(t, error))
  }
  return [value, set]
}
