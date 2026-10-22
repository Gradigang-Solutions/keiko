import { settingSpecs, type SettingKey, type SettingValue } from '@keiko/commands'
import { ParsedInput } from '../forms/ParsedInput'
import { numberOf } from '../forms/parse'
import { useSetting } from './useSetting'

type NumberSetting = { [K in SettingKey]: SettingValue<K> extends number ? K : never }[SettingKey]

/** A number field bound to a setting, checked by the setting's own rules as it's typed. */
export function SettingNumber({ setting, suffix }: { setting: NumberSetting; suffix: string }) {
  const [value, set] = useSetting(setting)
  if (value === undefined) return null
  return (
    <ParsedInput
      value={String(value)}
      parse={numberOf(settingSpecs[setting].schema)}
      onCommit={(next) => set(next as never)}
      suffix={suffix}
    />
  )
}
