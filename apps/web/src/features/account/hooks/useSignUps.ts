import { useEffect, useState } from 'react'
import {
  heldInvite,
  registrationMode,
  type RegistrationMode,
} from '@/shared/lib/account/auth/invite'

export function useSignUps() {
  const [mode, setMode] = useState<RegistrationMode | null>(null)
  useEffect(() => {
    let live = true
    void registrationMode().then((answer) => live && setMode(answer))
    return () => {
      live = false
    }
  }, [])
  const invited = heldInvite() !== null
  const shut = mode === 'closed' ? 'closed' : mode === 'invite' && !invited ? 'invite' : null
  return { shut, invited: invited && mode !== 'closed' } as const
}
