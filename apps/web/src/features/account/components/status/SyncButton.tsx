import { CloudAlert, CloudCheck, CloudOff, CloudSync } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useAccountStatus } from '../../hooks/useAccountStatus'
import { SignInDialog } from '../signIn/SignInDialog'

export function SyncButton() {
  const [signingIn, setSigningIn] = useState(false)
  const { shown, primary, signedIn } = useAccountStatus(() => setSigningIn(true))
  const Icon = !signedIn ? CloudOff : shown.warn ? CloudAlert : shown.busy ? CloudSync : CloudCheck
  return (
    <>
      <IconButton
        label={`${primary.label} · ${shown.line}`}
        size="lg"
        shape="round"
        tone="normal"
        onClick={primary.run}
      >
        <Icon className="size-5.5" />
      </IconButton>
      <SignInDialog mode={signingIn ? 'signIn' : null} onClose={() => setSigningIn(false)} />
    </>
  )
}
