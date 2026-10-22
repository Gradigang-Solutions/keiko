import { useSettingOptions, type SettingOptions } from '@/shared/hooks/useSettingOptions'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { useSetting } from '../hooks/useSetting'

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
