import type { MessageKey } from '@keiko/i18n'
import { SignInError } from '@/shared/lib/account/auth/authClient'
import { signUpRefusal } from '@/shared/lib/account/auth/invite'
import { messageOf } from '@/shared/lib/errors'

type Translate = (key: MessageKey) => string

export function failureText(t: Translate, error: unknown): string {
  if (error instanceof SignInError) {
    const refusal = signUpRefusal(error.reason)
    if (refusal) return t(`signIn.${refusal}`)
    return (error.status ?? 0) >= 500 ? t('admin.unreachable') : error.message
  }
  const network = error instanceof TypeError || error instanceof DOMException
  return network ? t('admin.unreachable') : messageOf(error)
}

export function providerFailure(t: Translate, search: string): string | null {
  const code = new URLSearchParams(search).get('error')
  if (code === null) return null
  const refusal = signUpRefusal(code)
  if (refusal) return t(`signIn.${refusal}`)
  if (code === 'access_denied') return t('appSignIn.cancelled')
  if (code === 'email_not_verified') return t('settings.linkUnverified')
  return t('appSignIn.providerFailed')
}
