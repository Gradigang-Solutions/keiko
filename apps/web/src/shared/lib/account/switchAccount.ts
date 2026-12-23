import type { WebDevice } from '../device'
import { deviceSessions, makeActive, noteSession } from './auth/sessions'
import type { Library } from './library'
import { reloadIntoSplash } from '../screen/splash'
import { runByItself } from '../screen/openWork'
import { setLeaving, SWITCHED_OFFLINE } from './leaving'

/** Switching works offline and never hangs on the server. */
const SWITCH_MS = 3000

/**
 * Offline, the active session stays another account's: the library's syncs are refused
 * until the user picks which account to use.
 */
export async function switchAccount(device: WebDevice, library: Library): Promise<void> {
  setLeaving(true)
  try {
    let active = false
    if (library.accountId) {
      const sessions = navigator.onLine ? await deviceSessions(SWITCH_MS).catch(() => null) : null
      const session = sessions?.find((s) => s.account.userId === library.accountId)
      if (!sessions || session) noteSession()
      if (session) {
        active = await makeActive(session.token, SWITCH_MS).then(
          () => true,
          () => false,
        )
      }
    }
    // Switched without the server: its session becomes the active one once it can be reached.
    if (library.accountId && !active) sessionStorage.setItem(SWITCHED_OFFLINE, library.id)
    else sessionStorage.removeItem(SWITCHED_OFFLINE)
    await device.registry.switchTo(library.id)
  } catch (error) {
    // Should the other account's session be the active one by now, the server refuses
    // these syncs and the user picks which account to use.
    sessionStorage.removeItem(SWITCHED_OFFLINE)
    setLeaving(false)
    throw error
  }
  reloadIntoSplash()
}

export async function openNewLibrary(device: WebDevice, name: string): Promise<void> {
  const library = await device.registry.create(name)
  setLeaving(true)
  await device.registry.switchTo(library.id)
  reloadIntoSplash()
}

export async function settleOfflineSwitch(
  device: WebDevice,
): Promise<'active' | 'signedOut' | null> {
  if (sessionStorage.getItem(SWITCHED_OFFLINE) !== device.library.id) return null
  const active = await activateLibraryAccount(device)
  sessionStorage.removeItem(SWITCHED_OFFLINE)
  return active ? 'active' : 'signedOut'
}

export const signOutByItself = ({ bus }: WebDevice) =>
  runByItself('account.signOut', () =>
    bus.execute('account.signOut', undefined, { confirmed: true }),
  )

/** False when the browser no longer holds the library's session. */
export async function activateLibraryAccount(device: WebDevice): Promise<boolean> {
  const owner = device.library.accountId
  const own = (await deviceSessions()).find((s) => s.account.userId === owner)
  if (own) {
    await makeActive(own.token)
    return true
  }
  await signOutByItself(device)
  return false
}
