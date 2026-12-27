import { signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import { shell } from '@/shared/lib/native/shell'
import type { SignIn } from '../../hooks/useSignIn'
import { BrowserSignInButton } from './BrowserSignInButton'
import { SignInForm } from './SignInForm'

export function SignInPanel({ signIn, recovery = true }: { signIn: SignIn; recovery?: boolean }) {
  if (shell())
    return <BrowserSignInButton busy={signIn.busy} error={signIn.error} onSignIn={signIn.browser} />
  return <SignInForm signIn={signIn} creation={!signInUnderway()} recovery={recovery} />
}
