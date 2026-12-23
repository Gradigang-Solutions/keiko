import type { SignedInAccount } from '@keiko/commands'
import { accountOf, client, LIMIT_MS, SignInError } from './authClient'

export async function currentAccount(): Promise<SignedInAccount | null> {
  const { data, error } = await client.getSession()
  if (error) {
    throw new SignInError(error.message ?? 'The session couldn’t be read', null, error.status)
  }
  return data ? accountOf(data.user) : null
}

export function currentAccountWithin(ms: number): Promise<SignedInAccount | null> {
  return Promise.race([
    currentAccount(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new SignInError('The session took too long to read')), ms),
    ),
  ])
}

export interface DeviceSession {
  token: string
  account: SignedInAccount
}

const sessionNoted = 'keiko:sessionMade'

export const sessionMayBeHeld = () => localStorage.getItem(sessionNoted) !== null

export const noteSession = () => localStorage.setItem(sessionNoted, '1')

export const forgetSession = () => localStorage.removeItem(sessionNoted)

export const knownTokens = new Map<string, string>()

export async function deviceSessions(ms = LIMIT_MS): Promise<DeviceSession[]> {
  const { data, error } = await client.multiSession.listDeviceSessions({
    fetchOptions: { signal: AbortSignal.timeout(ms) },
  })
  if (error) throw new SignInError(error.message ?? 'The sessions couldn’t be read')
  const sessions = (data ?? []).map((item) => ({
    token: item.session.token,
    account: accountOf(item.user),
  }))
  knownTokens.clear()
  for (const session of sessions) knownTokens.set(session.account.userId, session.token)
  return sessions
}

export async function makeActive(token: string, ms = LIMIT_MS): Promise<void> {
  const { error } = await client.multiSession.setActive({
    sessionToken: token,
    fetchOptions: { signal: AbortSignal.timeout(ms) },
  })
  if (error) throw new SignInError(error.message ?? 'The session couldn’t be switched')
}
