import {
  type CommandMap,
  settingCommandId,
  type SettingKey,
  type SettingValue,
} from '@keiko/commands'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { useLongChanges } from '@/shared/hooks/useLongChanges'

type SettingParams<K extends SettingKey> = CommandMap[`settings.${K}.set`]['params']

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
