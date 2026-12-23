import { passkeyClient } from '@better-auth/passkey/client'
import { CommandError, realEmail, type SignedInAccount } from '@keiko/commands'
import { FRESH_SIGN_IN, refusalReason } from '@keiko/data'
import { createAuthClient } from 'better-auth/client'
import { multiSessionClient } from 'better-auth/client/plugins'

// Ceremonies run here, not in commands: a passkey dialog or a provider's page can wait minutes.
export const api = '/api'

// Marks passkey requests so the server drops the session they carry, which Better Auth would
// otherwise tie the new sign-in to (offering or registering that account's passkeys).
let startingSignIn = false

export async function asNewSignIn<T>(ceremony: () => Promise<T>): Promise<T> {
  startingSignIn = true
  try {
    return await ceremony()
  } finally {
    startingSignIn = false
  }
}

const APART_HEADER = 'x-keiko-app-sign-in'
let apartChallenge: string | null = null

export function signInApart(challenge: string): void {
  apartChallenge = challenge
}

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (apartChallenge) headers.set(APART_HEADER, apartChallenge)
  return fetch(`${api}${path}`, { ...init, headers })
}

export const client = createAuthClient({
  baseURL: `${location.origin}${api}/auth`,
  plugins: [passkeyClient(), multiSessionClient()],
  fetchOptions: {
    onRequest(context) {
      if (apartChallenge) context.headers.set(APART_HEADER, apartChallenge)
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
  readonly status: number | null
  constructor(message: string, reason: string | null = null, status: number | null = null) {
    super(message)
    this.reason = reason
    this.status = status
  }
}

export const needsFreshSignIn = (error: unknown) =>
  (error instanceof SignInError && error.reason === FRESH_SIGN_IN) ||
  (error instanceof CommandError && error.code === 'freshSignInRequired')

// A passkey-only account's email is a server placeholder.
export const accountOf = (user: {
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
export const LIMIT_MS = 15_000

export async function post<R>(path: string, body: unknown = {}): Promise<R> {
  const response = await apiFetch(path, {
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
      response.status,
    )
  }
  return answer as R
}

/** Null when the user cancelled the dialog. */
export function unwrap<T>(result: {
  data: T | null
  error: {
    message?: string | undefined
    code?: string | undefined
    status?: number | undefined
  } | null
}) {
  if (result.error) {
    // WebAuthn's own refusal: the dialog was closed or timed out.
    if (/cancel|abort|not ?allowed/i.test(`${result.error.code} ${result.error.message}`)) {
      return null
    }
    throw new SignInError(
      result.error.message ?? 'Sign-in failed',
      refusalReason(result.error),
      result.error.status,
    )
  }
  return result.data
}

export async function providers(): Promise<Provider[]> {
  const response = await apiFetch('/account/providers')
  if (!response.ok) return []
  return ((await response.json()) as { providers: Provider[] }).providers
}
