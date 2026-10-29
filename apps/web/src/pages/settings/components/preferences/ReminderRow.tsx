import type { MessageKey } from '@keiko/i18n'
import { useReminderState } from '@/features/reminders'
import { useT } from '@/shared/hooks/i18n/useT'
import { settingDefault } from '@/shared/hooks/read/useSettingValue'
import { SettingRow } from '@/shared/ui/SettingRow'
import { Choice } from '../Choice'
import { useSetting } from '../../hooks/useSetting'

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)
const OFF = 'off'

export function ReminderRow({
  setting,
  label,
  body,
}: {
  setting: 'general.dailyReminder' | 'general.streakReminder'
  label: MessageKey
  body: MessageKey
}) {
  const t = useT()
  const [stored, set] = useSetting(setting)
  const reminder = stored ?? settingDefault(setting)
  const { state, allow } = useReminderState()
  const id = `setting-${setting}`
  const choose = (value: string) => {
    if (value === OFF) return set({ ...reminder, enabled: false })
    // The browser asks only from the user's own action, before anything is awaited.
    if (state === 'needsPermission') void allow()
    set({ enabled: true, time: value })
  }
  const hours = HOURS.includes(reminder.time) ? HOURS : [reminder.time, ...HOURS]
  return (
    <SettingRow label={t(label)} description={t(body)} htmlFor={id}>
      <Choice
        id={id}
        mono
        value={reminder.enabled ? reminder.time : OFF}
        onChange={choose}
        options={[
          { value: OFF, label: t('settings.reminders.off') },
          ...hours.map((h) => ({ value: h, label: h })),
        ]}
      />
    </SettingRow>
  )
}
