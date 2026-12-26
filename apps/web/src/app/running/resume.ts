import type { WebDevice } from '@/shared/lib/device'
import {
  currentAccount,
  deviceSessions,
  makeActive,
  forgetSession,
  sessionMayBeHeld,
  type DeviceSession,
} from '@/shared/lib/account/auth/sessions'
import {
  sessionMade,
  signInNote,
  signInSettled,
  signInUnderway,
} from '@/shared/lib/account/auth/startSignIn'
import { settleSignOut, signOutOwed } from '@/shared/lib/account/auth/signOut'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { signOutByItself } from '@/shared/lib/account/switchAccount'
import type { Library } from '@/shared/lib/account/library'
import { finishSignIn, keepAdminAccess, leaveFor, recordSignIn } from '@/features/account'
import { signInIsLate } from '../startup/browserReturn'
import { SWITCHED_OFFLINE } from '@/shared/lib/account/leaving'

/** React may run the start-up effect twice in development. */
const resumed = new WeakMap<WebDevice, Promise<void>>()

type Offer = (library: Library) => void

export function resumeSession(device: WebDevice, offer: Offer): Promise<void> {
  let once = resumed.get(device)
  if (!once) resumed.set(device, (once = resume(device, offer, signInIsLate)))
  return once
}

export async function finishUnderway(device: WebDevice, offer: Offer): Promise<boolean> {
  await resumed.get(device)?.catch(() => {})
  if (!signInUnderway()) return false
  await resume(device, offer, () => true)
  return true
}

async function sessionExpected(device: WebDevice): Promise<boolean> {
  if (signInUnderway() || (await device.bus.query('account.get'))?.userId) return true
  return device.library.accountId !== null && sessionMayBeHeld()
}

async function resume(device: WebDevice, offer: Offer, late: () => boolean): Promise<void> {
  if (!navigator.onLine) return
  await settleSignOut()
  if (!(await sessionExpected(device))) return
  const note = signInNote()
  let sessions: DeviceSession[]
  try {
    sessions = await deviceSessions(10_000)
  } catch {
    return
  }
  const made = signInUnderway() ? await sessionMade(sessions) : null
  const other = made && (await recordSignIn(device, made.account, note))
  if (other && !late()) {
    await leaveFor(device, other, note)
    reloadIntoSplash()
    return
  }
  try {
    await resumeOwn(device, sessions)
  } finally {
    signInSettled(note)
    if (other) offer(other)
  }
}

async function resumeOwn(device: WebDevice, sessions: DeviceSession[]): Promise<void> {
  const owner = device.library.accountId
  const own = owner ? sessions.find((s) => s.account.userId === owner) : undefined
  const recorded = await device.bus.query('account.get')
  if (!own) {
    forgetSession()
    // The session the browser holds is another account's, which must never sync this library.
    if (recorded?.userId) await signOutByItself(device)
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
  else void keepAdminAccess(device, own.account.userId).catch(console.error)
}
