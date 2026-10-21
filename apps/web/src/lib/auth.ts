import { passkeyClient } from '@better-auth/passkey/client'
import { CommandError, realEmail, type AuthService, type SignedInAccount } from '@keiko/commands'
import { FRESH_SIGN_IN, refusalReason } from '@keiko/data'
import { createAuthClient } from 'better-auth/client'
import { multiSessionClient } from 'better-auth/client/plugins'

// Ceremonies run here, not in commands: a passkey dialog or a provider's page can wait minutes.
const api = '/api'

// Marks passkey requests so the server drops the session they carry, which Better Auth would
// otherwise tie the new sign-in to (offering or registering that account's passkeys).
let startingSignIn = false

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

export class SignInError extends Error {
  override name = 'SignInError'
  readonly reason: string | null
  constructor(message: string, reason: string | null = null) {
    super(message)
    this.reason = reason
  }
}

export const needsFreshSignIn = (error: unknown) =>
  (error instanceof SignInError && error.reason === FRESH_SIGN_IN) ||
  (error instanceof CommandError && error.code === 'freshSignInRequired')

// A passkey-only account's email is a server placeholder.
const accountOf = (user: {
  id: string
  name: string
  email: string
  image?: string | null | undefined
}): SignedInAccount => ({
  userId: user.id,
  name: user.name,
  email: realEmail(user.email),
  image: user.image ?? null,
})

// A sign-in must never wait on a server that hangs.
const LIMIT_MS = 15_000

async function post<R>(path: string, body: unknown = {}): Promise<R> {
  const response = await fetch(`${api}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LIMIT_MS),
  })
  const answer = (await response.json().catch(() => null)) as
    | (R & {
        error?: string
        error_description?: string
        message?: string
        reason?: string
        code?: string
      })
    | null
  if (!response.ok) {
    // Ours (`error`), Better Auth's (`message`) or an OAuth refusal (`error_description`).
    const message = answer?.error_description ?? answer?.message ?? answer?.error
    throw new SignInError(
      message ?? `The server answered ${response.status}`,
      refusalReason(answer),
    )
  }
  return answer as R
}

/** Null when the user cancelled the dialog. */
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

export async function currentAccount(): Promise<SignedInAccount | null> {
  const { data, error } = await client.getSession()
  if (error) throw new SignInError(error.message ?? 'The session couldn’t be read')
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

export async function providers(): Promise<Provider[]> {
  const response = await fetch(`${api}/account/providers`)
  if (!response.ok) return []
  return ((await response.json()) as { providers: Provider[] }).providers
}

export interface DeviceSession {
  token: string
  account: SignedInAccount
}

let known = new Map<string, string>()

export async function deviceSessions(ms = LIMIT_MS): Promise<DeviceSession[]> {
  const { data, error } = await client.multiSession.listDeviceSessions({
    fetchOptions: { signal: AbortSignal.timeout(ms) },
  })
  if (error) throw new SignInError(error.message ?? 'The sessions couldn’t be read')
  const sessions = (data ?? []).map((item) => ({
    token: item.session.token,
    account: accountOf(item.user),
  }))
  known = new Map(sessions.map((session) => [session.account.userId, session.token]))
  return sessions
}

export async function makeActive(token: string, ms = LIMIT_MS): Promise<void> {
  const { error } = await client.multiSession.setActive({
    sessionToken: token,
    fetchOptions: { signal: AbortSignal.timeout(ms) },
  })
  if (error) throw new SignInError(error.message ?? 'The session couldn’t be switched')
}

export const hasPasskeys = () => typeof window !== 'undefined' && 'PublicKeyCredential' in window

export async function signInWithPasskey(): Promise<SignedInAccount | null> {
  await beginSignIn()
  const data = unwrap(await asNewSignIn(() => client.signIn.passkey()))
  return data ? accountOf(data.user) : null
}

// The session tokens held before a sign-in left the page (provider, reload mid-ceremony), so the
// next start finds the new session; `unknown` when unread, and then the active session is the new one.
const underway = 'keiko:signingIn'

export const signInUnderway = () => sessionStorage.getItem(underway) !== null

export const signInSettled = () => sessionStorage.removeItem(underway)

async function noteSignIn(): Promise<void> {
  const before = await deviceSessions()
    .then((sessions) => sessions.map((session) => session.token))
    .catch(() => 'unknown' as const)
  sessionStorage.setItem(underway, JSON.stringify(before))
}

export async function sessionMade(sessions: DeviceSession[]): Promise<DeviceSession | null> {
  const noted = sessionStorage.getItem(underway)
  if (noted === null) return null
  const before = JSON.parse(noted) as string[] | 'unknown'
  if (before !== 'unknown')
    return sessions.find((session) => !before.includes(session.token)) ?? null
  const active = await currentAccount().catch(() => null)
  return sessions.find((session) => session.account.userId === active?.userId) ?? null
}

export async function signInWithProvider(
  provider: Provider,
  { returnTo }: { returnTo?: string } = {},
): Promise<void> {
  await beginSignIn()
  // Back on a page of its own (connecting an app), the sign-in isn't the app's to route.
  if (!returnTo) await noteSignIn()
  const result = await client.signIn.social({ provider, callbackURL: returnTo ?? location.origin })
  if (result.error && !returnTo) signInSettled()
  unwrap(result)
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

// The key is made before the account is recorded: a recovery used the old one up, and recording
// can be refused.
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
  // The account exists from here: if reading it fails, the note lets the next start record it.
  const account = await currentAccountWithin(LIMIT_MS)
  if (!account) throw new SignInError('The passkey was saved, but the sign-in didn’t finish')
  return { account, recoveryKey: await newRecoveryKey() }
}

export async function signUpWithPasskey() {
  const { context } = await post<{ context: string }>('/account/passkey-signup')
  return registerWithGrant(context)
}

export async function recover(recoveryKey: string) {
  const { context } = await post<{ context: string }>('/account/recover', { recoveryKey })
  return registerWithGrant(context)
}

export function replaceRecoveryKey(): Promise<string> {
  return post<{ recoveryKey: string }>('/account/recovery-key').then((answer) => answer.recoveryKey)
}

export async function newRecoveryKey(): Promise<string | null> {
  return post<{ recoveryKey: string }>('/account/recovery-key')
    .then((answer) => answer.recoveryKey)
    .catch(() => null)
}

// Sign-outs the server didn't get (offline). Each names its session so a later sign-in of the
// same account is never ended; token null when unknown, resolved at the next read of the sessions.
interface Owed {
  userId: string
  token: string | null
}
const signOutsOwed = 'keiko:signOutOwed'

const owed = (): Owed[] => {
  try {
    return JSON.parse(localStorage.getItem(signOutsOwed) ?? '[]') as Owed[]
  } catch {
    return []
  }
}
const setOwed = (entries: Owed[]) =>
  entries.length > 0
    ? localStorage.setItem(signOutsOwed, JSON.stringify(entries))
    : localStorage.removeItem(signOutsOwed)

// Cancelled after `ms`: a late answer could change the cookies after a newer sign-in.
async function revoke(token: string, ms = 10_000): Promise<boolean> {
  try {
    const { error } = await client.multiSession.revoke({
      sessionToken: token,
      fetchOptions: { signal: AbortSignal.timeout(ms) },
    })
    return !error
  } catch {
    return false
  }
}

export const authService: AuthService = {
  async signOut(userId) {
    const token =
      known.get(userId) ??
      (await deviceSessions(10_000)
        .then((sessions) => sessions.find((s) => s.account.userId === userId)?.token)
        .catch(() => null)) ??
      null
    const rest = owed().filter((entry) => entry.userId !== userId || entry.token !== token)
    const ended = token !== null && (await revoke(token))
    if (token !== null) known.delete(userId)
    setOwed(ended ? rest : [...rest, { userId, token }])
  },
}

export const signOutOwed = (session: DeviceSession) =>
  owed().some(
    (entry) =>
      entry.token === session.token ||
      (entry.token === null && entry.userId === session.account.userId),
  )

export async function settleSignOut(): Promise<void> {
  const entries = owed()
  if (entries.length === 0) return
  let sessions: DeviceSession[]
  try {
    sessions = await deviceSessions(10_000)
  } catch {
    return
  }
  const left: Owed[] = []
  for (const entry of entries) {
    const token =
      entry.token ?? sessions.find((s) => s.account.userId === entry.userId)?.token ?? null
    if (token === null || !sessions.some((s) => s.token === token)) continue
    if (!(await revoke(token))) left.push({ userId: entry.userId, token })
  }
  setOwed(left)
}

// The server's limit.
const MAXIMUM_SESSIONS = 20

// Past the session limit the server makes the new session active without listing it, so the app
// would never find it.
async function beginSignIn(): Promise<void> {
  await settleSignOut()
  // One whose session couldn't be resolved would take the new session for it: a sign-in needs
  // the server anyway.
  if (owed().some((entry) => entry.token === null)) {
    throw new SignInError('The server can’t be reached. Check your connection and try again.')
  }
  const held = await deviceSessions().catch(() => null)
  if (held && held.length >= MAXIMUM_SESSIONS) {
    throw new SignInError(
      `${MAXIMUM_SESSIONS} accounts are signed in on this browser. Sign out of one first.`,
    )
  }
}
