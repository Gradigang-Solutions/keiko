import { apiFetch } from './authClient'

const KEY = 'keiko:invite'
const ANSWER_MS = 5_000
const JOIN = /^\/join\/([A-Za-z0-9-]{1,100})\/?$/

type RegistrationMode = 'open' | 'invite' | 'closed'
export type SignUpRefusal = 'registrationClosed' | 'inviteInvalid'

const refusals: Record<string, SignUpRefusal> = {
  registration_closed: 'registrationClosed',
  invite_invalid: 'inviteInvalid',
  registrationClosed: 'registrationClosed',
  inviteInvalid: 'inviteInvalid',
}

export function keepInvite(): void {
  const code = JOIN.exec(location.pathname)?.[1]
  if (!code) return
  localStorage.setItem(KEY, code)
  history.replaceState(null, '', '/')
}

export const heldInvite = (): string | null => localStorage.getItem(KEY)

export const dropInvite = (): void => localStorage.removeItem(KEY)

export const signUpRefusal = (reason: string | null | undefined): SignUpRefusal | null =>
  (reason && refusals[reason]) || null

export function takeSignUpRefusal(): SignUpRefusal | null {
  const params = new URLSearchParams(location.search)
  const refusal = signUpRefusal(params.get('error'))
  if (!refusal) return null
  params.delete('error')
  const rest = params.toString()
  history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}`)
  return refusal
}

export interface SignUpState {
  mode: RegistrationMode
  passkey: boolean
}

export async function signUpState(): Promise<SignUpState | null> {
  try {
    const response = await apiFetch('/account/registration', {
      signal: AbortSignal.timeout(ANSWER_MS),
    })
    return response.ok ? ((await response.json()) as SignUpState) : null
  } catch {
    return null
  }
}
