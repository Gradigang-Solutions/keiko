import { signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import { useSignIn } from '../../hooks/useSignIn'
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
  return (
    <SignInForm
      signIn={signIn}
      onState={onState}
      creation={!signInUnderway()}
      recovery={recovery}
    />
  )
}
