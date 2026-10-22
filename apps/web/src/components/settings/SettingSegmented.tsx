import { useSettingOptions, type SettingOptions } from '@/lib/settings/useSettingOptions'
import { Segmented } from '../controls/Segmented'
import { useSetting } from './useSetting'

export function SettingSegmented<K extends keyof SettingOptions>({
  setting,
  label,
}: {
  setting: K
  label: string
}) {
  const options = useSettingOptions()
  const [value, set] = useSetting(setting)
  return (
    <Segmented
      label={label}
      value={value as string | undefined}
      onChange={(next) => set(next as never)}
      options={options[setting]}
    />
  )
}
