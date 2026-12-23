import type { WebDevice } from '@/shared/lib/device'
import {
  currentAccount,
  deviceSessions,
  makeActive,
  forgetSession,
  sessionMayBeHeld,
  type DeviceSession,
} from '@/shared/lib/account/auth/sessions'
import { sessionMade, signInSettled, signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import { settleSignOut, signOutOwed } from '@/shared/lib/account/auth/signOut'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { finishSignIn, routeSignIn } from '@/features/account'
import { SWITCHED_OFFLINE } from '@/shared/lib/account/leaving'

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

async function sessionExpected(device: WebDevice): Promise<boolean> {
  if (signInUnderway() || (await device.bus.query('account.get'))?.userId) return true
  return device.library.accountId !== null && sessionMayBeHeld()
}

async function resume(device: WebDevice): Promise<void> {
  if (!navigator.onLine) return
  await settleSignOut()
  if (!(await sessionExpected(device))) return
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
    forgetSession()
    // The session the browser holds is another account's, which must never sync this library.
    if (recorded?.userId)
      await device.bus.execute('account.signOut', undefined, { confirmed: true })
    return
  }
  // A session whose sign-out couldn't be made yet stays unused: the user signed out.
  if (signOutOwed(own)) return
  const active = await currentAccount().catch(() => null)
  if (active?.userId !== own.account.userId) await makeActive(own.token)
  sessionStorage.removeItem(SWITCHED_OFFLINE)
  const same =
    recorded?.userId === own.account.userId &&
    recorded.name === own.account.name &&
    recorded.email === own.account.email &&
    recorded.image === own.account.image
  if (!same) await finishSignIn(device, own.account)
}
