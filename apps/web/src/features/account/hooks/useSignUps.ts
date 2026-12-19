import { useEffect, useState } from 'react'
import { heldInvite, signUpState, type SignUpState } from '@/shared/lib/account/auth/invite'

export function useSignUps() {
  const [state, setState] = useState<SignUpState | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void signUpState().then((answer) => live && setState(answer))
    return () => {
      live = false
    }
  }, [])
  const invited = heldInvite() !== null
  const mode = state?.mode ?? null
  const shut = mode === 'closed' ? 'closed' : mode === 'invite' && !invited ? 'invite' : null
  return {
    shut,
    passkey: state?.passkey !== false,
    offline: state !== undefined && shut === null,
  } as const
}
