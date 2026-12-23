import type { InterfaceLanguage } from '@keiko/core'
import { useEffect, useSyncExternalStore } from 'react'
import { useIntl } from 'react-intl'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import type { SyncController } from '@/shared/lib/sync/controller'
import { keepReminders, type ReminderState } from '../lib/keepReminders'
import {
  askAsRemindersStart,
  askOnPhone,
  onPhoneAccess,
  phoneAccess,
  phoneState,
} from '../lib/phoneAccess'
import { askPermission, pushSupport } from '../lib/push'

let state: ReminderState | null = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let running: Promise<void> | null = null
let again = false

/**
 * One at a time, read again when asked meanwhile: an older run finishing last would hand the
 * server settings that have changed since. Offline, the next start or sync tries again.
 */
function refresh(device: WebDevice, language: InterfaceLanguage): Promise<void> {
  again = true
  running ??= (async () => {
    while (again) {
      again = false
      try {
        state = await keepReminders(device, language)
        for (const listener of listeners) listener()
      } catch (error) {
        console.error(error)
        // What this browser can do doesn't wait on the server.
        if (device.library.accountId) state = pushSupport()
        for (const listener of listeners) listener()
      }
    }
    running = null
  })()
  return running
}

export function useKeepReminders(device: WebDevice, sync: SyncController) {
  const language = useIntl().locale as InterfaceLanguage
  const daily = useSettingValue('general.dailyReminder')
  const streak = useSettingValue('general.streakReminder')
  const { lastSyncedAt } = useSyncView(sync)
  const account = useQuery('account.get', undefined)
  const userId = account === undefined ? undefined : (account?.userId ?? null)
  const wanted = JSON.stringify([daily, streak])
  useEffect(() => {
    if (userId !== undefined && !shell()) void refresh(device, language)
  }, [device, language, wanted, lastSyncedAt, userId])
}

/** What stands between this device and its reminders, and asking for permission. */
export function useReminderState() {
  const device = useDevice()
  const language = useIntl().locale as InterfaceLanguage
  const pushed = useSyncExternalStore(subscribe, () => state)
  const access = useSyncExternalStore(onPhoneAccess, phoneAccess)
  const daily = useSettingValue('general.dailyReminder')
  const streak = useSettingValue('general.streakReminder')
  if (shell()) {
    const reminding = Boolean(daily?.enabled || streak?.enabled)
    return {
      state: access && phoneState(access, reminding),
      allow: () => void askOnPhone().catch(console.error),
      turnOn: () => void askAsRemindersStart().catch(console.error),
    }
  }
  const allow = () => void askPermission().then(() => refresh(device, language))
  return {
    state: pushed,
    allow,
    turnOn: () => pushed === 'needsPermission' && allow(),
  }
}
