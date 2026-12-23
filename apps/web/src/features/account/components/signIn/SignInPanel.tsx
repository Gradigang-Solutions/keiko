import { useEffect } from 'react'
import { signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import { shell } from '@/shared/lib/native/shell'
import { useSignIn } from '../../hooks/useSignIn'
import { BrowserSignInButton } from './BrowserSignInButton'
import { SignInForm, type SignInState } from './SignInForm'

export function SignInPanel({
  onDone,
  onState,
  recovery = true,
}: {
  onDone?: () => void
  onState?: (state: SignInState) => void
  recovery?: boolean
}) {
  const signIn = useSignIn(onDone)
  const app = shell()
  const { busy } = signIn
  useEffect(() => {
    if (app) onState?.({ view: 'main', busy })
  }, [app, busy, onState])
  if (app) return <BrowserSignInButton busy={busy} error={signIn.error} onSignIn={signIn.browser} />
  return (
    <SignInForm
      signIn={signIn}
      onState={onState}
      creation={!signInUnderway()}
      recovery={recovery}
    />
  )
}
