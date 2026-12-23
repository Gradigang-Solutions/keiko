import { CommandError, type SignedInAccount } from '@keiko/commands'
import type { WebDevice } from '@/shared/lib/device'
import { currentAccount, sessionMayBeHeld } from '@/shared/lib/account/auth/sessions'
import { dropInvite } from '@/shared/lib/account/auth/invite'
import { signInSettled } from '@/shared/lib/account/auth/startSignIn'
import { reloadLibrary } from './openLibrary'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { deviceName } from './deviceName'
import { setLeaving } from '@/shared/lib/account/leaving'

export const isAnotherLibrary = (error: unknown) =>
  error instanceof CommandError && error.data?.['reason'] === 'anotherLibrary'

export async function finishSignIn(device: WebDevice, account: SignedInAccount): Promise<void> {
  const { bus } = device
  await bus.execute('account.signIn', { account })
  signInSettled()
  dropInvite()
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

export async function routeSignIn(
  device: WebDevice,
  account: SignedInAccount,
): Promise<'here' | 'elsewhere'> {
  const { registry } = device
  sessionMayBeHeld()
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
  setLeaving(true)
  signInSettled()
  return 'elsewhere'
}

export async function goToActiveAccount(device: WebDevice): Promise<void> {
  const active = await currentAccount()
  if (!active) return
  if ((await routeSignIn(device, active)) === 'elsewhere') reloadIntoSplash()
}
