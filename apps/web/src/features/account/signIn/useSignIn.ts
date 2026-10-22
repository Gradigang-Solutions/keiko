import type { SignedInAccount } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { isAnotherLibrary, routeSignIn } from '@/lib/account/finishSignIn'
import { recover, signUpWithPasskey } from '@/lib/account/auth/passkeyAccount'
import { signInWithPasskey, signInWithProvider } from '@/lib/account/auth/startSignIn'
import type { Provider } from '@/lib/account/auth/authClient'
import { useDevice } from '@/lib/device/DeviceContext'
import { messageOf, useBusy } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { reloadIntoSplash } from '@/lib/screen/splash'
import { useSync } from '@/lib/sync/context'
import { askName } from '../profile/NameStepDialog'
import { showRecoveryKey } from '../recoveryKey'

/** Every way to sign in, and what follows: this library, another one, the recovery key. */
export function useSignIn(onDone?: () => void) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const [busy, during] = useBusy()
  const [error, setError] = useState<string | null>(null)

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
      (failure) => setError(messageOf(failure)),
    )
  }

  return {
    busy,
    error,
    clearError: () => setError(null),
    passkey: () => void attempt(() => signInWithPasskey(), complete),
    provider: (provider: Provider) =>
      void attempt(
        () => signInWithProvider(provider).then(() => null),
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
