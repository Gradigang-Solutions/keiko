import type { SignedInAccount } from '@keiko/commands'
import { currentAccount, deviceSessions, type DeviceSession } from '@/lib/account/auth/sessions'
import { signOutOwed } from '@/lib/account/auth/signOut'
import { api, LIMIT_MS, post, SignInError } from '@/lib/account/auth/authClient'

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

export interface ConnectingApp {
  name: string
  site: string | null
}

export async function connectingApp(query: string): Promise<ConnectingApp | null> {
  const clientId = new URLSearchParams(query).get('client_id')
  if (!clientId) return null
  const response = await fetch(`${api}/auth/oauth2/public-client-prelogin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, oauth_query: query }),
    signal: AbortSignal.timeout(LIMIT_MS),
  })
  if (response.status >= 400 && response.status < 500) return null
  if (!response.ok) throw new SignInError(`The server answered ${response.status}`)
  const app = (await response.json()) as { client_name?: string; client_uri?: string }
  return { name: app.client_name ?? clientId, site: app.client_uri ?? null }
}

export async function answerApp(query: string, accept: boolean): Promise<string> {
  const { url } = await post<{ url: string }>('/auth/oauth2/consent', {
    accept,
    oauth_query: query,
  })
  return url
}
