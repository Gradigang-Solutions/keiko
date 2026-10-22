import { useSettingValue } from '@/lib/read/useSettingValue'

/** False while the setting is read: no screen shows a way into AI until it's known to be on. */
export const useAiEnabled = () => useSettingValue('ai.enabled') === true
