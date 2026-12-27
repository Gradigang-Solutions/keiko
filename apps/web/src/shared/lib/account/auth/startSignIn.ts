import type { SignedInAccount } from '@keiko/commands'
import { accountOf, asNewSignIn, client, SignInError, unwrap, type Provider } from './authClient'
import { heldInvite } from './invite'
import {
  currentAccount,
  deviceSessions,
  knownTokens,
  noteSession,
  type DeviceSession,
} from './sessions'
import { settleSignOut, signOutUnresolved } from './signOut'

export const hasPasskeys = () => typeof window !== 'undefined' && 'PublicKeyCredential' in window

export async function signInWithPasskey(): Promise<SignedInAccount | null> {
  await beginSignIn()
  return askPasskey()
}

export async function askPasskey(): Promise<SignedInAccount | null> {
  const data = unwrap(await asNewSignIn(() => client.signIn.passkey()))
  return data ? accountOf(data.user) : null
}

// The session tokens held before a sign-in left the page (provider, reload mid-ceremony), so the
// next start finds the new session; `unknown` when unread, and then the active session is the new one.
const underway = 'keiko:signingIn'

export const signInUnderway = () => sessionStorage.getItem(underway) !== null

let notes = 0

export const signInNote = () => notes

export function signInSettled(note = notes): void {
  if (note === notes) sessionStorage.removeItem(underway)
}

function sessionComing() {
  noteSession()
  knownTokens.clear()
}

type HeldSessions = string[] | 'unknown'

export const heldSessions = (): Promise<HeldSessions> =>
  deviceSessions()
    .then((sessions) => sessions.map((session) => session.token))
    .catch(() => 'unknown' as const)

export function noteSignIn(before: HeldSessions): number {
  sessionStorage.setItem(underway, JSON.stringify(before))
  sessionComing()
  return ++notes
}

export async function sessionMade(sessions: DeviceSession[]): Promise<DeviceSession | null> {
  const noted = sessionStorage.getItem(underway)
  if (noted === null) return null
  const before = JSON.parse(noted) as HeldSessions
  if (before !== 'unknown') {
    const held = new Set(before)
    return sessions.find((session) => !held.has(session.token)) ?? null
  }
  const active = await currentAccount().catch(() => null)
  return sessions.find((session) => session.account.userId === active?.userId) ?? null
}

export async function signInWithProvider(
  provider: Provider,
  { returnTo }: { returnTo?: string } = {},
): Promise<void> {
  await beginSignIn()
  // Back on a page of its own (connecting an app), the sign-in isn't the app's to route.
  if (!returnTo) noteSignIn(await heldSessions())
  const result = await askProvider(provider, returnTo ?? location.origin)
  if (result.error && !returnTo) signInSettled()
  unwrap(result)
}

export const goToProvider = async (provider: Provider, back: string) =>
  unwrap(await askProvider(provider, back))

function askProvider(provider: Provider, back: string) {
  const invite = heldInvite()
  return client.signIn.social({
    provider,
    callbackURL: back,
    errorCallbackURL: back,
    ...(invite ? { additionalData: { invite } } : {}),
  })
}

// The server's limit.
const MAXIMUM_SESSIONS = 20

// Past the session limit the server makes the new session active without listing it, so the app
// would never find it.
export async function beginSignIn(): Promise<void> {
  await settleSignOut()
  // One whose session couldn't be resolved would take the new session for it: a sign-in needs
  // the server anyway.
  if (signOutUnresolved()) {
    throw new SignInError('The server can’t be reached. Check your connection and try again.')
  }
  const held = await deviceSessions().catch(() => null)
  if (held && held.length >= MAXIMUM_SESSIONS) {
    throw new SignInError(
      `${MAXIMUM_SESSIONS} accounts are signed in on this browser. Sign out of one first.`,
    )
  }
  sessionComing()
}
