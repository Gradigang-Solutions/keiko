import { CommandError, type SignedInAccount } from '@keiko/commands'
import {
  currentAccount,
  deviceSessions,
  makeActive,
  sessionMade,
  settleSignOut,
  signInSettled,
  signInUnderway,
  signOutOwed,
  type DeviceSession,
} from '@/lib/auth'
import type { Library } from '@/lib/libraries'
import { reloadLibrary } from '@/lib/openLibrary'
import { reloadIntoSplash } from '@/lib/splash'
import type { WebDevice } from '@/app/device'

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

export const isAnotherLibrary = (error: unknown) =>
  error instanceof CommandError && error.data?.['reason'] === 'anotherLibrary'

export async function finishSignIn(device: WebDevice, account: SignedInAccount): Promise<void> {
  const { bus } = device
  await bus.execute('account.signIn', { account })
  signInSettled()
  await device.registry.setProfile(account.userId, {
    name: account.name,
    email: account.email,
    image: account.image,
  })
  await reloadLibrary(device)
  // Not waited for: a device that isn't registered still syncs.
  void bus
    .execute('device.register', { deviceId: device.deviceId, name: deviceName(), platform: 'web' })
    .catch((error: unknown) => console.error(error))
}

/** The active session may already be the next library's account's: nothing syncs. */
let leaving = false
export const leavingLibrary = () => leaving

export async function routeSignIn(
  device: WebDevice,
  account: SignedInAccount,
): Promise<'here' | 'elsewhere'> {
  const { registry } = device
  // The registry's: attached or renamed since the app started, perhaps.
  const library = (await registry.get(device.library.id)) ?? device.library
  const own = await registry.forAccount(account.userId)
  if (own?.id === library.id || (!own && library.accountId === null)) {
    if (!own) await registry.attach(library.id, account.userId)
    await finishSignIn(device, account)
    return 'here'
  }
  const target = own ?? (await registry.libraryFor(account.userId))
  await registry.setProfile(account.userId, {
    name: account.name,
    email: account.email,
    image: account.image,
  })
  await registry.switchTo(target.id)
  leaving = true
  signInSettled()
  return 'elsewhere'
}

export async function openNewLibrary(device: WebDevice, name: string): Promise<void> {
  const library = await device.registry.create(name)
  leaving = true
  await device.registry.switchTo(library.id)
  reloadIntoSplash()
}

const switchedOffline = 'keiko:switchedOffline'

export async function settleOfflineSwitch(
  device: WebDevice,
): Promise<'active' | 'signedOut' | null> {
  if (sessionStorage.getItem(switchedOffline) !== device.library.id) return null
  const active = await activateLibraryAccount(device)
  sessionStorage.removeItem(switchedOffline)
  return active ? 'active' : 'signedOut'
}

/** Switching works offline and never hangs on the server. */
const SWITCH_MS = 3000

/**
 * Offline, the active session stays another account's: the library's syncs are refused
 * until the user picks which account to use.
 */
export async function switchAccount(device: WebDevice, library: Library): Promise<void> {
  leaving = true
  try {
    let active = false
    if (library.accountId && navigator.onLine) {
      const session = (await deviceSessions(SWITCH_MS).catch(() => [])).find(
        (s) => s.account.userId === library.accountId,
      )
      if (session) {
        active = await makeActive(session.token, SWITCH_MS).then(
          () => true,
          () => false,
        )
      }
    }
    // Switched without the server: its session becomes the active one once it can be reached.
    if (library.accountId && !active) sessionStorage.setItem(switchedOffline, library.id)
    else sessionStorage.removeItem(switchedOffline)
    await device.registry.switchTo(library.id)
  } catch (error) {
    // Should the other account's session be the active one by now, the server refuses
    // these syncs and the user picks which account to use.
    sessionStorage.removeItem(switchedOffline)
    leaving = false
    throw error
  }
  reloadIntoSplash()
}

/** False when the browser no longer holds the library's session. */
export async function activateLibraryAccount(device: WebDevice): Promise<boolean> {
  const owner = device.library.accountId
  const own = (await deviceSessions()).find((s) => s.account.userId === owner)
  if (own) {
    await makeActive(own.token)
    return true
  }
  await device.bus.execute('account.signOut', undefined, { confirmed: true })
  return false
}

export async function goToActiveAccount(device: WebDevice): Promise<void> {
  const active = await currentAccount()
  if (!active) return
  if ((await routeSignIn(device, active)) === 'elsewhere') reloadIntoSplash()
}

/** React may run the start-up effect twice in development. */
const resumed = new WeakMap<WebDevice, Promise<void>>()

export function resumeSession(device: WebDevice): Promise<void> {
  let once = resumed.get(device)
  if (!once) resumed.set(device, (once = resume(device)))
  return once
}

export async function finishUnderway(device: WebDevice): Promise<boolean> {
  if (!signInUnderway()) return false
  await resume(device)
  return true
}

async function resume(device: WebDevice): Promise<void> {
  if (!navigator.onLine) return
  await settleSignOut()
  let sessions: DeviceSession[]
  try {
    sessions = await deviceSessions(10_000)
  } catch {
    return
  }
  if (signInUnderway()) {
    const made = await sessionMade(sessions)
    if (!made) signInSettled()
    else if ((await routeSignIn(device, made.account)) === 'elsewhere') {
      reloadIntoSplash()
      return
    }
  }
  const owner = device.library.accountId
  const own = owner ? sessions.find((s) => s.account.userId === owner) : undefined
  const recorded = await device.bus.query('account.get')
  if (!own) {
    // The session the browser holds is another account's, which must never sync this library.
    if (recorded?.userId)
      await device.bus.execute('account.signOut', undefined, { confirmed: true })
    return
  }
  // A session whose sign-out couldn't be made yet stays unused: the user signed out.
  if (signOutOwed(own)) return
  const active = await currentAccount().catch(() => null)
  if (active?.userId !== own.account.userId) await makeActive(own.token)
  sessionStorage.removeItem(switchedOffline)
  const same =
    recorded?.userId === own.account.userId &&
    recorded.name === own.account.name &&
    recorded.email === own.account.email &&
    recorded.image === own.account.image
  if (!same) await finishSignIn(device, own.account)
}
