import { useT } from '@/shared/hooks/i18n/useT'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { ReminderRow } from './ReminderRow'
import { RemindersNotice } from './RemindersNotice'

export function RemindersGroup() {
  const t = useT()
  return (
    <SettingsGroup title={t('settings.group.reminders')} caption={t('settings.reminders.caption')}>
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
