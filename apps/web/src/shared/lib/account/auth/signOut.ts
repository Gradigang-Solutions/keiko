import type { AuthService } from '@keiko/commands'
import { client } from './authClient'
import { deviceSessions, forgetSession, knownTokens, type DeviceSession } from './sessions'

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

const settled = (entry: Owed) =>
  setOwed(owed().filter((o) => o.userId !== entry.userId || o.token !== entry.token))
const owe = (entry: Owed) => {
  settled(entry)
  setOwed([...owed(), entry])
}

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
    forgetSession()
    const sessions = await deviceSessions(10_000).catch(() => null)
    if (!sessions) {
      owe({ userId, token: knownTokens.get(userId) ?? null })
      return
    }
    const token = sessions.find((s) => s.account.userId === userId)?.token
    if (token && !(await revoke(token))) owe({ userId, token })
  },
}

export const signOutOwed = (session: DeviceSession) =>
  owed().some(
    (entry) =>
      entry.token === session.token ||
      (entry.token === null && entry.userId === session.account.userId),
  )

export const signOutUnresolved = () => owed().some((entry) => entry.token === null)

export async function settleSignOut(): Promise<void> {
  const entries = owed()
  if (entries.length === 0) return
  let sessions: DeviceSession[]
  try {
    sessions = await deviceSessions(10_000)
  } catch {
    return
  }
  for (const entry of entries) {
    const token =
      // react-doctor-disable-next-line react-doctor/js-index-maps -- a device holds a few sessions
      entry.token ?? sessions.find((s) => s.account.userId === entry.userId)?.token ?? null
    const held = token !== null && sessions.some((s) => s.token === token)
    // react-doctor-disable-next-line react-doctor/async-await-in-loop -- each one changes the cookies the next one sends
    const ended = !held || (await revoke(token))
    settled(entry)
    if (!ended) owe({ userId: entry.userId, token })
  }
}
