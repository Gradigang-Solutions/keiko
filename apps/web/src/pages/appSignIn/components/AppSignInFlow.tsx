import { useT } from '@/shared/hooks/i18n/useT'
import { AuthFrame, RecoveryKeyDialog, SignInForm } from '@/features/account'
import { useAppSignIn } from '../hooks/useAppSignIn'
import { ReadyStep } from './ReadyStep'

export function AppSignInFlow() {
  const t = useT()
  const { state, signIn, open } = useAppSignIn()
  return (
    <AuthFrame snug title={t('appSignIn.title')}>
      {state.step === 'loading' && <p className="text-ink-3">{t('connect.loading')}</p>}
      {state.step === 'invalid' && <p className="text-lead text-ink-2">{t('appSignIn.invalid')}</p>}
      {state.step === 'signIn' && <SignInForm signIn={signIn} />}
      {state.step === 'ready' && (
        <ReadyStep
          account={state.account}
          busy={signIn.busy}
          error={signIn.error}
          again={state.held !== undefined}
          onOpen={open}
        />
      )}
      {state.step === 'done' && <p className="text-lead text-ink-2">{t('appSignIn.done')}</p>}
      <RecoveryKeyDialog />
    </AuthFrame>
  )
}
