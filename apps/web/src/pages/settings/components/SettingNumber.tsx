import { settingSpecs, type SettingKey, type SettingValue } from '@keiko/commands'
import { ParsedInput } from '@/shared/ui/forms/ParsedInput'
import { numberOf } from '@/shared/lib/parse'
import { useSetting } from '../hooks/useSetting'

type NumberSetting = { [K in SettingKey]: SettingValue<K> extends number ? K : never }[SettingKey]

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
