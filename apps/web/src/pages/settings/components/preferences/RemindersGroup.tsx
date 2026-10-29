import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { useReminderState, type ReminderState } from '@/features/reminders'
import { useT } from '@/shared/hooks/i18n/useT'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { ReminderRow } from './ReminderRow'

export function RemindersGroup() {
  const t = useT()
  return (
    <SettingsGroup title={t('settings.group.reminders')} caption={t('settings.reminders.caption')}>
      <NotificationsRow />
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

const blockers: Partial<Record<ReminderState, MessageKey>> = {
  needsPermission: 'settings.reminders.needsPermission',
  denied: 'settings.reminders.denied',
  needsHomeScreen: 'settings.reminders.needsHomeScreen',
  unsupported: 'settings.reminders.unsupported',
  noServer: 'settings.reminders.noServer',
  noAccount: 'settings.reminders.noAccount',
}

/** Only while something stands between this device and its reminders. */
function NotificationsRow() {
  const t = useT()
  const { state, allow } = useReminderState()
  const blocker = state ? blockers[state] : undefined
  if (!blocker) return null
  return (
    <SettingRow label={t('settings.reminders.notifications')} description={t(blocker)}>
      {state === 'needsPermission' && (
        <Button variant="outline" size="sm" onClick={() => void allow()}>
          {t('settings.reminders.allow')}
        </Button>
      )}
    </SettingRow>
  )
}
