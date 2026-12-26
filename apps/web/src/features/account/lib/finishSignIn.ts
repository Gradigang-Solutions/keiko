import { CommandError, type SignedInAccount } from '@keiko/commands'
import type { WebDevice } from '@/shared/lib/device'
import { currentAccount, noteSession } from '@/shared/lib/account/auth/sessions'
import { dropInvite } from '@/shared/lib/account/auth/invite'
import { signInNote, signInSettled } from '@/shared/lib/account/auth/startSignIn'
import { keepAdminAccess } from './keepAdminAccess'
import { reloadLibrary } from './openLibrary'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { registerDevice } from './registerDevice'
import { setLeaving } from '@/shared/lib/account/leaving'
import type { Library } from '@/shared/lib/account/library'

export const isAnotherLibrary = (error: unknown) =>
  error instanceof CommandError && error.data?.['reason'] === 'anotherLibrary'

export async function finishSignIn(device: WebDevice, account: SignedInAccount): Promise<void> {
  const { bus } = device
  await bus.execute('account.signIn', { account })
  dropInvite()
  await device.registry.setProfile(account.userId, {
    name: account.name,
    email: account.email,
    image: account.image,
  })
  await reloadLibrary(device)
  // Not waited for: a device that isn't registered still syncs.
  void registerDevice(device).catch((error: unknown) => console.error(error))
  void keepAdminAccess(device, account.userId).catch((error: unknown) => console.error(error))
}

export async function recordSignIn(
  device: WebDevice,
  account: SignedInAccount,
  note: number,
): Promise<Library | null> {
  const { registry } = device
  noteSession()
  // The registry's: attached or renamed since the app started, perhaps.
  const library = (await registry.get(device.library.id)) ?? device.library
  const own = await registry.forAccount(account.userId)
  if (own?.id === library.id || (!own && library.accountId === null)) {
    if (!own) await registry.attach(library.id, account.userId)
    await finishSignIn(device, account)
    signInSettled(note)
    return null
  }
  const target = own ?? (await registry.libraryFor(account.userId))
  await registry.setProfile(account.userId, {
    name: account.name,
    email: account.email,
    image: account.image,
  })
  return target
}

export async function routeSignIn(
  device: WebDevice,
  account: SignedInAccount,
): Promise<'here' | 'elsewhere'> {
  const note = signInNote()
  const other = await recordSignIn(device, account, note)
  if (!other) return 'here'
  await leaveFor(device, other, note)
  return 'elsewhere'
}

export async function leaveFor(device: WebDevice, library: Library, note: number): Promise<void> {
  await device.registry.switchTo(library.id)
  setLeaving(true)
  signInSettled(note)
}

export async function goToActiveAccount(device: WebDevice): Promise<void> {
  const active = await currentAccount()
  if (!active) return
  if ((await routeSignIn(device, active)) === 'elsewhere') reloadIntoSplash()
}
