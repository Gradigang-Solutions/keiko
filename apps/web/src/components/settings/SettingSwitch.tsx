import type { SettingKey, SettingValue } from '@keiko/commands'
import { Switch } from '@keiko/ui-web/components/switch'
import { settingDefault } from '@/lib/read/useSettingValue'
import { useSetting } from './useSetting'

type OnOffSetting = { [K in SettingKey]: SettingValue<K> extends boolean ? K : never }[SettingKey]

/** A switch bound to an on/off setting, showing its default until it's read. */
export function SettingSwitch({
  setting,
  id,
  disabled,
}: {
  setting: OnOffSetting
  id?: string
  disabled?: boolean
}) {
  const [value, set] = useSetting(setting)
  return (
    <Switch
      id={id}
      disabled={disabled}
      checked={value ?? settingDefault(setting)}
      onCheckedChange={(on) => set(on as never)}
    />
  )
}
