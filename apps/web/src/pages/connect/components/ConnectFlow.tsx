import { FormError } from '@/shared/ui/forms/FormError'
import { useT } from '@/shared/hooks/i18n/useT'
import { AuthFrame } from '@/features/account'
import { AllowStep } from './AllowStep'
import { ConnectSignIn } from './ConnectSignIn'
import { useConnect } from '../hooks/useConnect'

/** A page of its own, with no library open: Keiko may well be open in another tab. */
export function ConnectFlow() {
  const t = useT()
  const connect = useConnect()
  const { state, error } = connect
  const named = state.step !== 'loading' && state.step !== 'invalid'
  return (
    <AuthFrame
      snug
      title={named ? t('connect.titleApp', { app: state.app.name }) : t('connect.title')}
      site={
        (state.step === 'signIn' || state.step === 'allow') && state.app.site
          ? hostOf(state.app.site)
          : null
      }
      below={
        state.step === 'allow' && (
          <p className="self-center text-center text-ui text-ink-3">{t('connect.later')}</p>
        )
      }
    >
      {state.step === 'loading' && <p className="text-ink-3">{t('connect.loading')}</p>}
      {state.step === 'invalid' && <p className="text-lead text-ink-2">{t('connect.invalid')}</p>}
      {state.step === 'signIn' && <ConnectSignIn app={state.app} connect={connect} />}
      {state.step === 'allow' && <AllowStep state={state} connect={connect} />}
      {state.step === 'leaving' && (
        <p className="text-lead text-ink-2">
          {state.accepted
            ? t('connect.allowed', { app: state.app.name })
            : t('connect.refused', { app: state.app.name })}
        </p>
      )}
      {error && <FormError className="mt-3">{error}</FormError>}
    </AuthFrame>
  )
}

function hostOf(site: string) {
  try {
    return new URL(site).host
  } catch {
    return site
  }
}
