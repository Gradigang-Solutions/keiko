import { CommandError, type SignedInAccount } from '@keiko/commands'
import { currentAccountWithin, settleSignOut, signInSettled, signInUnderway } from '../auth'
import type { WebDevice } from '../device'

/** This browser and system, as the device's name on the account ("Chrome · macOS"). */
export function deviceName(): string {
  const agent = navigator.userAgent
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Firefox\//.test(agent)
      ? 'Firefox'
      : /Chrome\//.test(agent)
        ? 'Chrome'
        : /Safari\//.test(agent)
          ? 'Safari'
          : 'Browser'
  const system = /iPhone|iPad/.test(agent)
    ? 'iOS'
    : /Android/.test(agent)
      ? 'Android'
      : /Mac OS X|Macintosh/.test(agent)
        ? 'macOS'
        : /Windows/.test(agent)
          ? 'Windows'
          : /CrOS/.test(agent)
            ? 'ChromeOS'
            : /Linux/.test(agent)
              ? 'Linux'
              : null
  return system ? `${browser} · ${system}` : browser
}

/** Whether a refusal is the device holding another account's library. */
export const isAnotherLibrary = (error: unknown) =>
  error instanceof CommandError && error.data?.['reason'] === 'anotherLibrary'

/**
 * After a sign-in ceremony: records the account (`account.signIn`) and registers this device.
 * Attaching the library is the next sync's (the sync controller asks when it must choose).
 */
export async function finishSignIn(device: WebDevice, account: SignedInAccount): Promise<void> {
  const { bus } = device
  await bus.execute('account.signIn', { account })
  signInSettled()
  // Not waited for: a device that isn't registered still syncs, and shows in the device list
  // once it is.
  void bus
    .execute('device.register', { deviceId: device.deviceId, name: deviceName(), platform: 'web' })
    .catch((error: unknown) => console.error(error))
}

/** One look at the session per page (React may run the start-up effect twice in development). */
const resumed = new WeakMap<WebDevice, Promise<void>>()

/**
 * At start, online: a sign-out owed to the server is made, and a sign-in under way in this tab
 * (a provider's, or a passkey sign-up or recovery interrupted by a reload) is recorded. Any
 * other session is left as it is: the device uses only the account it recorded. When the
 * session can't be read (offline, a failure, too slow), the sign-in waits for the next start.
 */
export function resumeSession(device: WebDevice): Promise<void> {
  let once = resumed.get(device)
  if (!once) resumed.set(device, (once = resume(device)))
  return once
}

/**
 * Finishes a sign-in still under way in this tab (one the start couldn't: offline, a failed
 * read), when the connection comes back.
 */
export async function finishUnderway(device: WebDevice): Promise<boolean> {
  if (!signInUnderway()) return false
  await resume(device)
  return true
}

async function resume(device: WebDevice): Promise<void> {
  if (!navigator.onLine) return
  // Given up (cancelled) after 10 seconds: an owed sign-out then waits for the next start.
  await settleSignOut()
  if (!signInUnderway()) return
  let account
  try {
    account = await currentAccountWithin(10_000)
  } catch {
    return
  }
  const recorded = await device.localStore.get('account', 'device')
  if (!account || recorded?.userId === account.userId) {
    signInSettled()
    return
  }
  await finishSignIn(device, account)
}
