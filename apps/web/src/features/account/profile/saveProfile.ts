import type { useDevice } from '@/lib/device/DeviceContext'
import type { Profile } from '@/lib/account/library'

/** Saves the profile to the account, then keeps it with this library for offline use. */
export async function saveProfile(
  device: ReturnType<typeof useDevice>,
  userId: string,
  update: { name?: string; image?: string | null },
  shown: Omit<Profile, 'image'>,
) {
  await device.bus.execute('account.profile.update', update)
  const saved = await device.bus.query('account.get')
  const profile = { ...shown, image: saved?.image ?? null }
  await device.registry.setProfile(userId, profile)
  device.library.profile = profile
}
