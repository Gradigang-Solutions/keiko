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
  if (shell())
    return <BrowserSignInButton busy={signIn.busy} error={signIn.error} onSignIn={signIn.browser} />
  return (
    <SignInForm
      signIn={signIn}
      onState={onState}
      creation={!signInUnderway()}
      recovery={recovery}
    />
  )
}
