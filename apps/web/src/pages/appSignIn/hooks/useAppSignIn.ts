import type { SignedInAccount } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { LIMIT_MS, post, signInApart, SignInError } from '@/shared/lib/account/auth/authClient'
import { currentAccountWithin } from '@/shared/lib/account/auth/sessions'
import { askPasskey, goToProvider } from '@/shared/lib/account/auth/startSignIn'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import {
  recoverApart,
  showRecoveryKey,
  signUpApart,
  type NewAccount,
  type SignInActions,
} from '@/features/account'
import { failureText, providerFailure } from '../lib/failure'
import { addressOf, linkTo, requestIn } from '../lib/request'

type AppSignInStep =
  { step: 'loading' | 'invalid' | 'signIn' | 'done' } | { step: 'ready'; account: SignedInAccount }

export function useAppSignIn() {
  const t = useT()
  const [request] = useState(() => requestIn(location.search))
  const [state, setState] = useState<AppSignInStep>({ step: request ? 'loading' : 'invalid' })
  const [busy, during] = useBusy()
  const [error, setError] = useState(() => (request ? providerFailure(t, location.search) : null))

  async function load() {
    try {
      const account = await currentAccountWithin(LIMIT_MS)
      setState(account ? { step: 'ready', account } : { step: 'signIn' })
    } catch (failure) {
      setError(failureText(t, failure))
      setState({ step: 'signIn' })
    }
  }

  useEffect(() => {
    if (!request) return
    signInApart(request.challenge)
    history.replaceState(null, '', addressOf(request))
    void load()
  }, [request])

  function attempt(action: () => Promise<unknown>) {
    if (!navigator.onLine) return setError(t('signIn.needsConnection'))
    setError(null)
    return void during(action, (failure) => setError(failureText(t, failure)))
  }

  function ceremony<T>(ask: () => Promise<T | null>, then: (result: T) => void) {
    return attempt(async () => {
      const result = await ask()
      if (result === null) setError(t('appSignIn.cancelled'))
      else then(result)
    })
  }

  function welcome({ account, recoveryKey }: NewAccount) {
    if (recoveryKey === null) setError(t('signIn.noRecoveryKey'))
    else showRecoveryKey(recoveryKey)
    setState({ step: 'ready', account })
  }

  async function openApp() {
    if (!request) return
    try {
      const { code } = await post<{ code: string }>('/app/code')
      setState({ step: 'done' })
      location.assign(linkTo(request, code))
    } catch (failure) {
      if (!(failure instanceof SignInError) || failure.status !== 401) throw failure
      setState({ step: 'signIn' })
      setError(t('appSignIn.expired'))
    }
  }

  const signIn: SignInActions = {
    busy,
    error,
    clearError: () => setError(null),
    passkey: () => ceremony(askPasskey, (account) => setState({ step: 'ready', account })),
    provider: (provider) =>
      ceremony(
        () => goToProvider(provider, location.href),
        () => {},
      ),
    create: () => ceremony(signUpApart, welcome),
    recover: (recoveryKey) => ceremony(() => recoverApart(recoveryKey), welcome),
  }

  return { state, signIn, open: () => attempt(openApp) }
}
