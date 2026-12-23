import { useState } from 'react'
import { AuthFrame, ServerForm, SignInPanel, type SignInState } from '@/features/account'
import { OfflineLink } from './components/OfflineLink'
import { ServerLine } from './components/ServerLine'
import { useServerMissing } from './hooks/useServerMissing'
import { useT } from '@/shared/hooks/i18n/useT'

/** No "Use offline" while a ceremony runs: by its end the browser may be signed in. */
export function SignInPage() {
  const t = useT()
  const serverMissing = useServerMissing()
  const [state, setState] = useState<SignInState>({ view: 'main', busy: false })
  if (serverMissing === undefined) return null
  if (serverMissing) {
    return (
      <AuthFrame title={t('server.title')} lead={t('server.body')}>
        <ServerForm />
      </AuthFrame>
    )
  }
  return (
    <AuthFrame
      title={t('signIn.headline')}
      lead={t('signIn.promise')}
      below={
        state.view === 'main' &&
        !state.busy && (
          <>
            <OfflineLink />
            <ServerLine />
          </>
        )
      }
    >
      <SignInPanel onState={setState} />
    </AuthFrame>
  )
}
