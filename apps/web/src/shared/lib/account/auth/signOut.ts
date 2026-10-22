import type { AuthService } from '@keiko/commands'
import { client } from './authClient'
import { deviceSessions, knownTokens, type DeviceSession } from './sessions'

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
      knownTokens.get(userId) ??
      (await deviceSessions(10_000)
        .then((sessions) => sessions.find((s) => s.account.userId === userId)?.token)
        .catch(() => null)) ??
      null
    const rest = owed().filter((entry) => entry.userId !== userId || entry.token !== token)
    const ended = token !== null && (await revoke(token))
    if (token !== null) knownTokens.delete(userId)
    setOwed(ended ? rest : [...rest, { userId, token }])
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
  const left: Owed[] = []
  for (const entry of entries) {
    const token =
      entry.token ?? sessions.find((s) => s.account.userId === entry.userId)?.token ?? null
    if (token === null || !sessions.some((s) => s.token === token)) continue
    if (!(await revoke(token))) left.push({ userId: entry.userId, token })
  }
  setOwed(left)
}
