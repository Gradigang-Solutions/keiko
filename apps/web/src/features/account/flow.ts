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
 * Records the account in the open library (`account.signIn`), and its profile in the registry
 * (for the account switcher), and registers this device.
 */
export async function finishSignIn(device: WebDevice, account: SignedInAccount): Promise<void> {
  const { bus } = device
  await bus.execute('account.signIn', { account })
  signInSettled()
  await device.registry.setProfile(account.userId, {
    name: account.name,
    email: account.email,
    image: account.image,
  })
  // The open library as the registry now has it (attached, its profile), for the app to show.
  await reloadLibrary(device)
  // Not waited for: a device that isn't registered still syncs, and shows in the device list
  // once it is.
  void bus
    .execute('device.register', { deviceId: device.deviceId, name: deviceName(), platform: 'web' })
    .catch((error: unknown) => console.error(error))
}

/**
 * The app is leaving the open library for another (a sign-in or a switch went there): the
 * browser's active session may be the other account's already, so nothing syncs meanwhile.
 */
let leaving = false
export const leavingLibrary = () => leaving

/**
 * After a sign-in ceremony, where the account goes (server.md §3.4): its own library on this
 * device, the open one made without an account (attached: the next sync asks how, when both
 * hold changes), or a new library. `here` when it's the open library (recorded now);
 * `elsewhere` when the app must reload into another (it records the account as it starts).
 */
export async function routeSignIn(
  device: WebDevice,
  account: SignedInAccount,
): Promise<'here' | 'elsewhere'> {
  const { registry } = device
  // As the registry has it now: attached or renamed since the app started, perhaps.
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

/**
 * Opens a new library without an account in place of this one (which stays on this device), named
 * `name`: it starts on How to start, as "Use offline" does on a new device.
 */
export async function openNewLibrary(device: WebDevice, name: string): Promise<void> {
  const library = await device.registry.create(name)
  leaving = true
  await device.registry.switchTo(library.id)
  reloadIntoSplash()
}

/** The library a switch opened without the server (see `settleOfflineSwitch`). */
const switchedOffline = 'keiko:switchedOffline'

/**
 * After a switch made offline, back online: the open library's session becomes the active one,
 * without asking (switching was the choice); `signedOut` when the browser no longer holds it.
 * Null when no such switch waits.
 */
export async function settleOfflineSwitch(
  device: WebDevice,
): Promise<'active' | 'signedOut' | null> {
  if (sessionStorage.getItem(switchedOffline) !== device.library.id) return null
  const active = await activateLibraryAccount(device)
  sessionStorage.removeItem(switchedOffline)
  return active ? 'active' : 'signedOut'
}

/** How long a switch waits on the server: switching works offline, and never hangs on it. */
const SWITCH_MS = 3000

/**
 * Opens another account's library, online or not: its session becomes the active one when the
 * server can be reached in time and the browser still holds it, and the app reloads into it.
 * Otherwise the active session is still another account's: the library's syncs are refused
 * until the user picks which account to use (the sync screens' dialog).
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
    // The open library stays, and syncs again. Should the other account's session be the active
    // one by now, the server refuses those syncs and the user picks which account to use.
    sessionStorage.removeItem(switchedOffline)
    leaving = false
    throw error
  }
  reloadIntoSplash()
}

/**
 * The browser's active account isn't the library's (the server refused it): the library's own
 * session becomes the active one. False when the browser no longer holds it: the library then
 * counts as signed out, and its account signs in again.
 */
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

/** The other way: the app opens the active account's library (made if it has none here). */
export async function goToActiveAccount(device: WebDevice): Promise<void> {
  const active = await currentAccount()
  if (!active) return
  if ((await routeSignIn(device, active)) === 'elsewhere') reloadIntoSplash()
}

/** One look at the sessions per page (React may run the start-up effect twice in development). */
const resumed = new WeakMap<WebDevice, Promise<void>>()

/**
 * At start, online: sign-outs owed to the server are made; a sign-in under way in this tab (a
 * provider's, or a passkey ceremony a reload cut short) is routed (`routeSignIn`, which may
 * reload); and the open library's account, if the browser holds its session, becomes the active
 * one and is recorded. Other sessions are left as they are. When the sessions can't be read
 * (offline, a failure, too slow), this waits for the next start, or the connection.
 */
export function resumeSession(device: WebDevice): Promise<void> {
  let once = resumed.get(device)
  if (!once) resumed.set(device, (once = resume(device)))
  return once
}

/** Finishes a sign-in still under way in this tab when the connection comes back. */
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
    // The browser no longer holds this library's session (it expired, or was ended from another
    // device): the session it does hold is another account's, which must never sync this
    // library. The library counts as signed out.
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
