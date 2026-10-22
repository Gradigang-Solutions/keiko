import { useSettingOptions, type SettingOptions } from '@/lib/settings/useSettingOptions'
import { Choice } from './Choice'
import { useSetting } from './useSetting'

/** A select bound to a setting that offers a few named choices. */
export function SettingChoice<K extends keyof SettingOptions>({
  setting,
  id,
}: {
  setting: K
  id: string
}) {
  const options = useSettingOptions()
  const [value, set] = useSetting(setting)
  return (
    <Choice
      id={id}
      value={value as string | undefined}
      onChange={(next) => set(next as never)}
      options={options[setting]}
    />
  )
}
