import { Button } from '@keiko/ui-web/components/button'
import { useEffect, useState } from 'react'
import { FormError } from '@/shared/ui/forms/FormError'
import { LabeledDivider } from '@/shared/ui/page/LabeledDivider'
import { hasPasskeys } from '@/shared/lib/account/auth/startSignIn'
import { useT } from '@/shared/hooks/i18n/useT'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { RecoverForm } from './RecoverForm'
import { SignInButtons } from './SignInButtons'
import type { Provider } from '@/shared/lib/account/auth/authClient'
import { useSignUps } from '../../hooks/useSignUps'

export interface SignInState {
  view: 'main' | 'recover'
  busy: boolean
}

export interface SignInActions {
  busy: boolean
  error: string | null
  clearError: () => void
  passkey: () => void
  provider: (provider: Provider) => void
  create: () => void
  recover: (recoveryKey: string) => void
}

export function SignInForm({
  signIn,
  onState,
  creation = true,
  recovery = true,
}: {
  signIn: SignInActions
  onState?: ((state: SignInState) => void) | undefined
  creation?: boolean
  recovery?: boolean
}) {
  const t = useT()
  const [view, setView] = useState<SignInState['view']>('main')
  const [recoveryKey, setRecoveryKey] = useState('')
  useOpenWork(recoveryKey !== '')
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
      {passkeys && creation && !signUps.shut && signUps.passkey && (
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
