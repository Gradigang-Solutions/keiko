import { client, unwrap, type Provider } from '@/shared/lib/account/auth/authClient'
import { deviceName } from './deviceName'

/** Where linking a provider comes back to: its failure as Better Auth's `error` parameter. */
export const RETURN_PATH = '/settings/sync'

/** False when the user cancelled the dialog. */
export async function addPasskey(): Promise<boolean> {
  return unwrap(await client.passkey.addPasskey({ name: deviceName() })) !== null
}

/** Leaves the page for the provider's. */
export async function linkProvider(provider: Provider): Promise<void> {
  const back = `${location.origin}${RETURN_PATH}`
  unwrap(await client.linkSocial({ provider, callbackURL: back, errorCallbackURL: back }))
}

export const linkFailure = (search: string): string | null =>
  location.pathname === RETURN_PATH ? new URLSearchParams(search).get('error') : null
