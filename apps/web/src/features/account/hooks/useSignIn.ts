import type { SignedInAccount } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { isAnotherLibrary, routeSignIn } from '../lib/finishSignIn'
import { recover, signUpWithPasskey } from '../lib/passkeyAccount'
import { signInWithPasskey, signInWithProvider } from '@/shared/lib/account/auth/startSignIn'
import { signInWithBrowser } from '@/shared/lib/native/browserSignIn'
import type { Provider } from '@/shared/lib/account/auth/authClient'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { messageOf } from '@/shared/lib/errors'
import { signUpRefusal } from '@/shared/lib/account/auth/invite'
import { SignInError } from '@/shared/lib/account/auth/authClient'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { useSync } from '@/shared/hooks/sync/useSync'
import type { SignInView } from '../components/signIn/SignInForm'
import { askName } from './useNameStep'
import { showRecoveryKey } from './useRecoveryKey'

export type SignIn = ReturnType<typeof useSignIn>

export function useSignIn(onDone?: () => void) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const [busy, during] = useBusy()
  useOpenWork(busy)
  const [error, setError] = useState<string | null>(null)
  const [view, show] = useState<SignInView>('main')

  async function complete(
    account: SignedInAccount,
    { reload = true } = {},
  ): Promise<'here' | 'elsewhere' | null> {
    try {
      const where = await routeSignIn(device, account)
      if (where === 'here') {
        await sync.accountChanged()
        void sync.syncNow()
        onDone?.()
      } else if (reload) reloadIntoSplash()
      return where
    } catch (failure) {
      setError(isAnotherLibrary(failure) ? t('signIn.anotherLibrary') : messageOf(failure))
      return null
    }
  }

  /** The key shows even when the account was refused: it's that account's only key now. */
  async function completeWithKey(result: { account: SignedInAccount; recoveryKey: string | null }) {
    const where = await complete(result.account, { reload: false })
    if (result.recoveryKey !== null) {
      showRecoveryKey(
        result.recoveryKey,
        where === 'elsewhere' ? () => reloadIntoSplash() : undefined,
      )
      return
    }
    if (where !== null) toast.warning(t('signIn.noRecoveryKey'))
    // The warning stays a moment before the reload.
    if (where === 'elsewhere') setTimeout(() => reloadIntoSplash(), 4000)
  }

  async function attempt<T>(
    ceremony: () => Promise<T | null>,
    then: (result: T) => Promise<unknown> | void,
  ) {
    if (!navigator.onLine) return setError(t('signIn.needsConnection'))
    setError(null)
    await during(
      async () => {
        const result = await ceremony()
        if (result !== null) await then(result)
      },
      (failure) => {
        const refusal = failure instanceof SignInError ? signUpRefusal(failure.reason) : null
        setError(refusal ? t(`signIn.${refusal}`) : messageOf(failure))
      },
    )
  }

  return {
    view,
    show,
    reset: () => {
      show('main')
      setError(null)
    },
    busy,
    error,
    clearError: () => setError(null),
    passkey: () => void attempt(() => signInWithPasskey(), complete),
    provider: (provider: Provider) =>
      void attempt(
        () => signInWithProvider(provider).then(() => null),
        () => {},
      ),
    browser: () =>
      void attempt(
        () => signInWithBrowser().then(() => null),
        () => {},
      ),
    create: () =>
      void attempt(signUpWithPasskey, async (result) => {
        await completeWithKey(result)
        askName(result.account.userId)
      }),
    recover: (key: string) => void attempt(() => recover(key), completeWithKey),
  }
}
