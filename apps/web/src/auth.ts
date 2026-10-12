import { passkeyClient } from '@better-auth/passkey/client'
import type { AuthService, SignedInAccount } from '@keiko/commands'
import { createAuthClient } from 'better-auth/client'

/**
 * Sign-in ceremonies against the server (server.md §3): Better Auth's browser client, a session
 * cookie on this origin (`/api`). These run in the interface, never in a command: a passkey
 * dialog or a provider's page can wait on the user for minutes. `account.signIn` then records
 * the account they ended with.
 */
const api = '/api'
const client = createAuthClient({
  baseURL: `${location.origin}${api}/auth`,
  plugins: [passkeyClient()],
})

export type Provider = 'google' | 'github' | 'discord'

/** A sign-in the server refused, or that failed on the way: `message` says what happened. */
export class SignInError extends Error {
  override name = 'SignInError'
}

/** A passkey-only account has no email: the server's placeholder isn't one (server.md §3.1). */
const accountOf = (user: {
  id: string
  name: string
  email: string
  image?: string | null | undefined
}): SignedInAccount => ({
  userId: user.id,
  name: user.name,
  email: user.email.endsWith('@passkey.invalid') ? null : user.email,
  image: user.image ?? null,
})

/** How long our own requests may take: a sign-in must never wait on a server that hangs. */
const LIMIT_MS = 15_000

async function post<R>(path: string, body: unknown = {}): Promise<R> {
  const response = await fetch(`${api}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LIMIT_MS),
  })
  const answer = (await response.json().catch(() => null)) as (R & { error?: string }) | null
  if (!response.ok) throw new SignInError(answer?.error ?? `The server answered ${response.status}`)
  return answer as R
}

/** Throws Better Auth's error as a `SignInError`; null when the user cancelled the dialog. */
function unwrap<T>(result: {
  data: T | null
  error: { message?: string | undefined; code?: string | undefined } | null
}) {
  if (result.error) {
    // WebAuthn's own refusal: the dialog was closed or timed out.
    if (/cancel|abort|not ?allowed/i.test(`${result.error.code} ${result.error.message}`)) {
      return null
    }
    throw new SignInError(result.error.message ?? 'Sign-in failed')
  }
  return result.data
}

/** The account of the session on this browser; null when signed out. */
export async function currentAccount(): Promise<SignedInAccount | null> {
  const { data, error } = await client.getSession()
  if (error) throw new SignInError(error.message ?? 'The session couldn’t be read')
  return data ? accountOf(data.user) : null
}

/**
 * The account of the session, or a failure after `ms` (a server that hangs must not hold up
 * the app's start).
 */
export function currentAccountWithin(ms: number): Promise<SignedInAccount | null> {
  return Promise.race([
    currentAccount(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new SignInError('The session took too long to read')), ms),
    ),
  ])
}

/** The providers set up on the server (passkeys always work). */
export async function providers(): Promise<Provider[]> {
  const response = await fetch(`${api}/account/providers`)
  if (!response.ok) return []
  return ((await response.json()) as { providers: Provider[] }).providers
}

/** Signs in with a passkey the user picks in the browser's passkey dialog. */
export async function signInWithPasskey(): Promise<SignedInAccount | null> {
  await beginSignIn()
  const data = unwrap(await client.signIn.passkey())
  return data ? accountOf(data.user) : null
}

/**
 * A sign-in under way in this tab: the app left for a provider's page, or a passkey ceremony
 * (sign-up, recovery) is saving a passkey whose account isn't recorded yet. A start in between
 * (the provider sending the browser back, a reload mid-ceremony) knows the session is one it
 * asked for. The device records the account as soon as the session exists, so the note lasts
 * only that long.
 */
const underway = 'keiko:signingIn'

/** Whether a sign-in is under way in this tab (see `underway`). */
export const signInUnderway = () => sessionStorage.getItem(underway) === '1'

/** The sign-in under way is over: its account recorded, or its session gone. */
export const signInSettled = () => sessionStorage.removeItem(underway)

/**
 * Leaves for the provider's page; the app comes back signed in (`signInUnderway`). Any session
 * the browser holds ends first, so a session found on the way back is the provider's new one,
 * never an older one (the user may come back without finishing).
 */
export async function signInWithProvider(provider: Provider): Promise<void> {
  await beginSignIn()
  await endSession()
  sessionStorage.setItem(underway, '1')
  const result = await client.signIn.social({ provider, callbackURL: location.origin })
  if (result.error) signInSettled()
  unwrap(result)
}

/**
 * Registers a passkey with a grant (`context`), signing in: the account, to record at once, and
 * its new recovery key (null when it couldn't be made). The key is made here, before the
 * account is recorded: a recovery has used the old one up, and recording can be refused.
 */
async function registerWithGrant(
  context: string,
): Promise<{ account: SignedInAccount; recoveryKey: string | null } | null> {
  await beginSignIn()
  sessionStorage.setItem(underway, '1')
  let added
  try {
    added = unwrap(await client.passkey.addPasskey({ context, createSession: true, name: 'Keiko' }))
  } catch (error) {
    signInSettled()
    throw error
  }
  if (added === null) {
    signInSettled()
    return null
  }
  // The account exists from here: should reading it fail now, the note lets the next start
  // record it.
  const account = await currentAccountWithin(LIMIT_MS)
  if (!account) throw new SignInError('The passkey was saved, but the sign-in didn’t finish')
  return { account, recoveryKey: await newRecoveryKey() }
}

/** A new account with a passkey alone. */
export async function signUpWithPasskey() {
  const { context } = await post<{ context: string }>('/account/passkey-signup')
  return registerWithGrant(context)
}

/** A new passkey on the account a recovery key belongs to (the key is used up). */
export async function recover(recoveryKey: string) {
  const { context } = await post<{ context: string }>('/account/recover', { recoveryKey })
  return registerWithGrant(context)
}

/**
 * A new recovery key for the signed-in account, replacing any earlier one, to show once; null
 * when it couldn't be made (the user makes one in Settings).
 */
export async function newRecoveryKey(): Promise<string | null> {
  return post<{ recoveryKey: string }>('/account/recovery-key')
    .then((answer) => answer.recoveryKey)
    .catch(() => null)
}

/** A sign-out the server didn't get (offline): owed, and made at the next start online. */
const signOutOwed = 'keiko:signOutOwed'

/** Ends the browser's session on the server, unless `ms` pass first (then it's cancelled). */
async function endSession(ms = 10_000): Promise<boolean> {
  try {
    // Cancelled rather than waited out: a late answer would clear the cookie of a session
    // started since.
    const { error } = await client.signOut({ fetchOptions: { signal: AbortSignal.timeout(ms) } })
    return !error
  } catch {
    return false
  }
}

/**
 * The session ends on the server (`account.signOut` and a refused sign-in use it). When the
 * server can't be reached, the sign-out is owed (`settleSignOut`): the device is signed out
 * already, and the session must not outlive it.
 */
export const authService: AuthService = {
  async signOut() {
    if (await endSession()) localStorage.removeItem(signOutOwed)
    else localStorage.setItem(signOutOwed, '1')
  },
}

/** At start, online: ends the session a sign-out left on the server, if one did. */
export async function settleSignOut(): Promise<void> {
  if (localStorage.getItem(signOutOwed) !== '1') return
  if (await endSession()) localStorage.removeItem(signOutOwed)
}

/**
 * Before any sign-in: a sign-out still owed is made now if it can be, and forgotten either way,
 * so it never ends the session this sign-in starts.
 */
async function beginSignIn(): Promise<void> {
  if (localStorage.getItem(signOutOwed) === '1') await endSession()
  localStorage.removeItem(signOutOwed)
}
