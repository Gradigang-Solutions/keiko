import type { SettingValue } from '@keiko/commands'
import type { InterfaceLanguage } from '@keiko/core'
import { deviceName } from '@/features/account'
import type { WebDevice } from '@/shared/lib/device'
import type { PhoneState } from './phoneAccess'
import { pushSubscription, pushSupport, type PushSupport } from './push'

export type ReminderState = PushSupport | PhoneState | 'noAccount' | 'noServer'

type Reminder = SettingValue<'general.dailyReminder'>

/**
 * Tells the server what this device wants: its reminders while it can push, none otherwise. Sent
 * again at each start, sync and change, so its zone and language stay the device's.
 */
export async function keepReminders(
  device: WebDevice,
  language: InterfaceLanguage,
): Promise<ReminderState> {
  if (!device.library.accountId) return 'noAccount'
  const { bus } = device
  if (!(await bus.query('account.get'))?.userId) return pushSupport()
  const publicKey = await bus.query('device.pushKey.get')
  if (!publicKey) return 'noServer'
  const general = await bus.query('settings.get', { section: 'general' })
  const daily = general['general.dailyReminder'] as Reminder
  const streak = general['general.streakReminder'] as Reminder
  const subscription = daily.enabled || streak.enabled ? await pushSubscription(publicKey) : null
  // Registered at sign-in, where a failure isn't tried again; registering again changes nothing.
  await bus.execute('device.register', {
    deviceId: device.deviceId,
    name: deviceName(),
    platform: 'web',
  })
  await bus.execute('device.reminders.set', {
    deviceId: device.deviceId,
    subscription,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language,
    daily: daily.enabled ? daily.time : null,
    streak: streak.enabled ? streak.time : null,
  })
  return pushSupport()
}
