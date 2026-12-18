import { api } from './authClient'

const KEY = 'keiko:invite'
const JOIN = /^\/join\/([A-Za-z0-9-]{1,100})\/?$/

type RegistrationMode = 'open' | 'invite' | 'closed'
export type SignUpRefusal = 'registrationClosed' | 'inviteInvalid' | 'domainRefused'

const refusals: Record<string, SignUpRefusal> = {
  registration_closed: 'registrationClosed',
  invite_invalid: 'inviteInvalid',
  domain_not_allowed: 'domainRefused',
  registrationClosed: 'registrationClosed',
  inviteInvalid: 'inviteInvalid',
  domainRefused: 'domainRefused',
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
  const response = await fetch(`${api}/account/registration`).catch(() => null)
  if (!response?.ok) return null
  return (await response.json()) as SignUpState
}
