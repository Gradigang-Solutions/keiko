import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { Switch } from '@keiko/ui-web/components/switch'
import { useReminderState, type ReminderState } from '@/features/reminders'
import { useT } from '@/shared/hooks/i18n/useT'
import { settingDefault } from '@/shared/hooks/read/useSettingValue'
import { SettingRow } from '@/shared/ui/SettingRow'
import { Choice } from '../Choice'
import { useSetting } from '../../hooks/useSetting'

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)

const notes: Partial<Record<ReminderState, MessageKey>> = {
  needsPermission: 'settings.reminders.needsPermission',
  denied: 'settings.reminders.denied',
  needsHomeScreen: 'settings.reminders.needsHomeScreen',
  unsupported: 'settings.reminders.unsupported',
  noServer: 'settings.reminders.noServer',
  noAccount: 'settings.reminders.noAccount',
}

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
  const note = reminder.enabled && state ? notes[state] : undefined
  const id = `setting-${setting}`
  const turn = (on: boolean) => {
    // The browser asks only from the click itself, before anything is awaited.
    if (on) void allow()
    set({ ...reminder, enabled: on })
  }
  return (
    <SettingRow
      label={t(label)}
      description={note ? `${t(body)} ${t(note)}` : t(body)}
      htmlFor={id}
    >
      {note === 'settings.reminders.needsPermission' && (
        <Button variant="outline" size="sm" onClick={() => void allow()}>
          {t('settings.reminders.allow')}
        </Button>
      )}
      <Choice
        id={`${id}-time`}
        mono
        value={reminder.time}
        onChange={(time) => set({ ...reminder, time })}
        options={(HOURS.includes(reminder.time) ? HOURS : [reminder.time, ...HOURS]).map((h) => ({
          value: h,
          label: h,
        }))}
      />
      <Switch id={id} checked={reminder.enabled} onCheckedChange={turn} />
    </SettingRow>
  )
}
