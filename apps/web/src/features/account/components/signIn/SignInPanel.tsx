import { Button } from '@keiko/ui-web/components/button'
import { useEffect, useState } from 'react'
import { FormError } from '@/shared/ui/forms/FormError'
import { LabeledDivider } from '@/shared/ui/page/LabeledDivider'
import { hasPasskeys, signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import { useT } from '@/shared/hooks/i18n/useT'
import { RecoverForm } from './RecoverForm'
import { SignInButtons } from './SignInButtons'
import { useSignIn } from '../../hooks/useSignIn'
import { useSignUps } from '../../hooks/useSignUps'

export interface SignInState {
  view: 'main' | 'recover'
  busy: boolean
}

export function SignInPanel({
  onDone,
  onState,
  recovery = true,
}: {
  onDone?: () => void
  onState?: (state: SignInState) => void
  recovery?: boolean
}) {
  const t = useT()
  const [view, setView] = useState<SignInState['view']>('main')
  const [recoveryKey, setRecoveryKey] = useState('')
  const signIn = useSignIn(onDone)
  const { busy, error } = signIn
  useEffect(() => onState?.({ view, busy }), [view, busy, onState])
  const passkeys = hasPasskeys()
  const signUps = useSignUps()

  if (view === 'recover')
    return (
      <RecoverForm
        busy={busy}
        error={error}
        recoveryKey={recoveryKey}
        onChange={setRecoveryKey}
        onRecover={signIn.recover}
        onBack={() => setView('main')}
      />
    )

  return (
    <div className="flex flex-col gap-2.5">
      <SignInButtons busy={busy} onPasskey={signIn.passkey} onProvider={signIn.provider} />
      {passkeys && !signInUnderway() && !signUps.shut && signUps.passkey && (
        <>
          <LabeledDivider className="my-1.5">{t('signIn.or')}</LabeledDivider>
          <Button
            variant="outline"
            size="xl"
            className="w-full"
            disabled={busy}
            onClick={signIn.create}
          >
            {t('signIn.createPasskey')}
          </Button>
        </>
      )}
      {signUps.shut && (
        <p className="text-center text-ui text-ink-3">
          {t(signUps.shut === 'closed' ? 'signIn.signUpsClosed' : 'signIn.inviteNeeded')}
        </p>
      )}
      {signUps.invited && <p className="text-center text-ui text-ink-3">{t('signIn.invited')}</p>}
      {error && <FormError>{error}</FormError>}
      {passkeys && recovery && (
        <button
          type="button"
          className="mt-1.5 self-center text-ui text-brand-text underline-offset-4 hover:underline"
          disabled={busy}
          onClick={() => {
            signIn.clearError()
            setView('recover')
          }}
        >
          {t('signIn.lost')}
        </button>
      )}
    </div>
  )
}
