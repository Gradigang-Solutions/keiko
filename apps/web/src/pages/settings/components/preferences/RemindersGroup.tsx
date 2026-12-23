import { useT } from '@/shared/hooks/i18n/useT'
import { shell } from '@/shared/lib/native/shell'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { ReminderRow } from './ReminderRow'
import { RemindersNotice } from './RemindersNotice'

export function RemindersGroup() {
  const t = useT()
  const caption = shell() ? 'settings.reminders.captionPhone' : 'settings.reminders.caption'
  return (
    <SettingsGroup title={t('settings.group.reminders')} caption={t(caption)}>
      <RemindersNotice />
      <ReminderRow
        setting="general.dailyReminder"
        label="settings.dailyReminder"
        body="settings.dailyReminderBody"
      />
      <ReminderRow
        setting="general.streakReminder"
        label="settings.streakReminder"
        body="settings.streakReminderBody"
      />
    </SettingsGroup>
  )
}
