import { shell, type ReminderAccess } from '@/shared/lib/native/shell'

export type PhoneState = 'ready' | 'needsPermission' | 'deniedOnPhone' | 'late'

let access: ReminderAccess | null = null
let askedExact = false
const listeners = new Set<() => void>()

export const phoneAccess = () => access

export function onPhoneAccess(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function readPhoneAccess(): Promise<ReminderAccess | null> {
  const read = (await shell()?.reminderAccess()) ?? null
  if (read?.notifications !== access?.notifications || read?.exact !== access?.exact) {
    access = read
    for (const listener of listeners) listener()
  }
  return read
}

export function phoneState(found: ReminderAccess, reminding: boolean): PhoneState {
  if (found.notifications === 'ask') return 'needsPermission'
  if (found.notifications === 'denied') return 'deniedOnPhone'
  return reminding && !found.exact ? 'late' : 'ready'
}

export async function askOnPhone(): Promise<void> {
  const app = shell()
  const found = await readPhoneAccess()
  if (found?.notifications === 'granted') await app?.askExact()
  else await app?.askNotifications()
  await readPhoneAccess()
}

export async function askAsRemindersStart(): Promise<void> {
  const app = shell()
  if ((await readPhoneAccess())?.notifications === 'ask') await app?.askNotifications()
  const found = await readPhoneAccess()
  if (found?.notifications !== 'granted' || found.exact || askedExact) return
  askedExact = true
  await app?.askExact()
}
