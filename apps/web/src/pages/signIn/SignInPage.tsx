import { useState } from 'react'
import { AuthFrame, SignInPanel, type SignInState } from '@/features/account'
import { OfflineLink } from './components/OfflineLink'
import { useT } from '@/shared/hooks/i18n/useT'

/** No "Use offline" while a ceremony runs: by its end the browser may be signed in. */
export function SignInPage() {
  const t = useT()
  const [state, setState] = useState<SignInState>({ view: 'main', busy: false })
  return (
    <AuthFrame
      title={t('signIn.headline')}
      lead={t('signIn.promise')}
      below={state.view === 'main' && !state.busy && <OfflineLink />}
    >
      <SignInPanel onState={setState} />
    </AuthFrame>
  )
}
