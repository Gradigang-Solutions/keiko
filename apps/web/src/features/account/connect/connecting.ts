import type { SignedInAccount } from '@keiko/commands'
import { currentAccount, deviceSessions, signOutOwed, type DeviceSession } from '@/lib/auth'

export const CONNECT_PATH = '/connect'

/** The app's request, signed by the server, as the page's query. */
export const signedQuery = () => location.search.replace(/^\?/, '')

/** The account signed in on this device, and the others it could use instead. */
export async function signedIn(): Promise<{
  account: SignedInAccount
  others: DeviceSession[]
} | null> {
  const [sessions, active] = await Promise.all([
    deviceSessions().catch(() => []),
    currentAccount().catch(() => null),
  ])
  if (!active) return null
  const mine = sessions.find((session) => session.account.userId === active.userId)
  // Signed out on this device, the server not told yet: unusable meanwhile.
  if (mine && signOutOwed(mine)) return null
  return {
    account: active,
    others: sessions.filter((session) => session !== mine && !signOutOwed(session)),
  }
}
