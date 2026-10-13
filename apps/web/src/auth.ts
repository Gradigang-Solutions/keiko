import { passkeyClient } from '@better-auth/passkey/client'
import type { AuthService, SignedInAccount } from '@keiko/commands'
import { createAuthClient } from 'better-auth/client'
import { multiSessionClient } from 'better-auth/client/plugins'

/**
 * Sign-in ceremonies against the server (server.md §3): Better Auth's browser client, session
 * cookies on this origin (`/api`). The browser may hold several accounts' sessions, one active
 * (the one requests carry): the app keeps the open library's account active (`flow.ts`). The
 * ceremonies run in the interface, never in a command: a passkey dialog or a provider's page
 * can wait on the user for minutes. `account.signIn` then records the account they ended with.
 */
const api = '/api'

/**
 * While a passkey ceremony starts a new sign-in (signing in, signing up, recovering): its
 * requests are marked so the server drops the session they carry (another account's, when one
 * is signed in), which Better Auth would tie the ceremony to: offering only that account's
 * passkeys, or registering the new passkey for it.
 */
let startingSignIn = false

/** Runs a ceremony that starts a new sign-in (see `startingSignIn`). */
async function asNewSignIn<T>(ceremony: () => Promise<T>): Promise<T> {
  startingSignIn = true
  try {
    return await ceremony()
  } finally {
    startingSignIn = false
  }
}

const client = createAuthClient({
  baseURL: `${location.origin}${api}/auth`,
  plugins: [passkeyClient(), multiSessionClient()],
  fetchOptions: {
    onRequest(context) {
      if (startingSignIn && /\/passkey\//.test(String(context.url))) {
        context.headers.set('x-keiko-new-sign-in', '1')
      }
      return context
    },
  },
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

/** An account's session in this browser. */
export interface DeviceSession {
  token: string
  account: SignedInAccount
}

/** The accounts signed in in this browser, each with its session; a failure after `ms`. */
export async function deviceSessions(ms = LIMIT_MS): Promise<DeviceSession[]> {
  const { data, error } = await client.multiSession.listDeviceSessions({
    fetchOptions: { signal: AbortSignal.timeout(ms) },
  })
  if (error) throw new SignInError(error.message ?? 'The sessions couldn’t be read')
  return (data ?? []).map((item) => ({ token: item.session.token, account: accountOf(item.user) }))
}

/** Makes a session the active one: the one this browser's requests carry. */
export async function makeActive(token: string): Promise<void> {
  const { error } = await client.multiSession.setActive({
    sessionToken: token,
    fetchOptions: { signal: AbortSignal.timeout(LIMIT_MS) },
  })
  if (error) throw new SignInError(error.message ?? 'The session couldn’t be switched')
}

/** Signs in with a passkey the user picks in the browser's passkey dialog. */
export async function signInWithPasskey(): Promise<SignedInAccount | null> {
  await beginSignIn()
  const data = unwrap(await asNewSignIn(() => client.signIn.passkey()))
  return data ? accountOf(data.user) : null
}

/**
 * A sign-in under way in this tab: the app left for a provider's page, or a passkey ceremony
 * (sign-up, recovery) is saving a passkey whose account isn't routed yet. Noted with the
 * sessions the browser held before it (their tokens), so a start in between (the provider
 * sending the browser back, a reload mid-ceremony) finds the session it made: the one that
 * wasn't there. `unknown` when they couldn't be read: then the active session is the new one.
 */
const underway = 'keiko:signingIn'

/** Whether a sign-in is under way in this tab (see `underway`). */
export const signInUnderway = () => sessionStorage.getItem(underway) !== null

/** The sign-in under way is over: its account routed, or its session gone. */
export const signInSettled = () => sessionStorage.removeItem(underway)

/** Notes a sign-in under way, with the sessions this browser holds now. */
async function noteSignIn(): Promise<void> {
  const before = await deviceSessions()
    .then((sessions) => sessions.map((session) => session.token))
    .catch(() => 'unknown' as const)
  sessionStorage.setItem(underway, JSON.stringify(before))
}

/** The session the sign-in under way made, if it's among `sessions`. */
export async function sessionMade(sessions: DeviceSession[]): Promise<DeviceSession | null> {
  const noted = sessionStorage.getItem(underway)
  if (noted === null) return null
  const before = JSON.parse(noted) as string[] | 'unknown'
  if (before !== 'unknown')
    return sessions.find((session) => !before.includes(session.token)) ?? null
  const active = await currentAccount().catch(() => null)
  return sessions.find((session) => session.account.userId === active?.userId) ?? null
}

/**
 * Leaves for the provider's page; the app comes back signed in (`sessionMade`). The sessions
 * already in the browser stay: the provider's becomes the active one.
 */
export async function signInWithProvider(provider: Provider): Promise<void> {
  await beginSignIn()
  await noteSignIn()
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
  await noteSignIn()
  let added
  try {
    added = unwrap(
      await asNewSignIn(() =>
        client.passkey.addPasskey({ context, createSession: true, name: 'Keiko' }),
      ),
    )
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

/** Sign-outs the server didn't get (offline), by account: owed, made at the next start online. */
const signOutsOwed = 'keiko:signOutOwed'

const owed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(signOutsOwed) ?? '[]') as string[]
  } catch {
    return []
  }
}
const setOwed = (userIds: string[]) =>
  userIds.length > 0
    ? localStorage.setItem(signOutsOwed, JSON.stringify(userIds))
    : localStorage.removeItem(signOutsOwed)

/**
 * Ends an account's session in this browser, unless `ms` pass first (then it's cancelled: a
 * late answer could change the browser's cookies after a newer sign-in).
 */
async function endSessionOf(userId: string, ms = 10_000): Promise<boolean> {
  try {
    const session = (await deviceSessions(ms)).find((s) => s.account.userId === userId)
    if (!session) return true
    const { error } = await client.multiSession.revoke({
      sessionToken: session.token,
      fetchOptions: { signal: AbortSignal.timeout(ms) },
    })
    return !error
  } catch {
    return false
  }
}

/**
 * An account's session ends (`account.signOut`, and a refused sign-in): the browser's other
 * accounts stay signed in. When the server can't be reached, the sign-out is owed
 * (`settleSignOut`): the library is signed out already, and the session must not outlive it.
 */
export const authService: AuthService = {
  async signOut(userId) {
    const rest = owed().filter((id) => id !== userId)
    setOwed((await endSessionOf(userId)) ? rest : [...rest, userId])
  },
}

/** Whether an account's sign-out is still owed: its session must not be used meanwhile. */
export const signOutOwed = (userId: string) => owed().includes(userId)

/** At start, online: ends the sessions sign-outs left on the server. */
export async function settleSignOut(): Promise<void> {
  const left: string[] = []
  for (const userId of owed()) if (!(await endSessionOf(userId))) left.push(userId)
  setOwed(left)
}

/**
 * Before any sign-in: the sign-outs still owed are made now if they can be, and forgotten
 * either way, so none ends the session this sign-in starts (it may be the same account's).
 */
async function beginSignIn(): Promise<void> {
  await settleSignOut()
  setOwed([])
}
