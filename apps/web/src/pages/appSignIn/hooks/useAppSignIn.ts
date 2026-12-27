import type { SignedInAccount } from '@keiko/commands'
import { useEffect, useEffectEvent, useState } from 'react'
import { LIMIT_MS, post, signInApart, SignInError } from '@/shared/lib/account/auth/authClient'
import { currentAccountWithin } from '@/shared/lib/account/auth/sessions'
import { addressOf, linkTo, requestIn } from '@/shared/lib/native/signInLink'
import { askPasskey, goToProvider } from '@/shared/lib/account/auth/startSignIn'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import {
  recoverApart,
  showRecoveryKey,
  signUpApart,
  type NewAccount,
  type SignInActions,
  type SignInView,
} from '@/features/account'
import { failureText, providerFailure } from '../lib/failure'

const LINK_MS = 55_000

interface HeldLink {
  link: string
  until: number
}

type AppSignInStep =
  | { step: 'loading' | 'invalid' | 'signIn' | 'done' }
  | { step: 'ready'; account: SignedInAccount; held?: HeldLink }

export function useAppSignIn() {
  const t = useT()
  const [request] = useState(() => requestIn(location.search))
  const [state, setState] = useState<AppSignInStep>({ step: request ? 'loading' : 'invalid' })
  const [busy, during] = useBusy()
  const [view, show] = useState<SignInView>('main')
  const [error, setError] = useState(() => (request ? providerFailure(t, location.search) : null))

  const load = useEffectEvent(async () => {
    try {
      const account = await currentAccountWithin(LIMIT_MS)
      setState(account ? { step: 'ready', account } : { step: 'signIn' })
    } catch (failure) {
      setError(failureText(t, failure))
      setState({ step: 'signIn' })
    }
  })

  useEffect(() => {
    if (!request) return
    signInApart(request.challenge)
    history.replaceState(null, '', addressOf(request))
    void load()
  }, [request])

  const heldExpired = useEffectEvent(expire)
  const held = state.step === 'ready' ? state.held : undefined
  useEffect(() => {
    if (!held) return
    const timer = setTimeout(() => heldExpired(), held.until - Date.now())
    return () => clearTimeout(timer)
  }, [held])

  function expire() {
    show('main')
    setState({ step: 'signIn' })
    setError(t('appSignIn.expired'))
  }

  function follow(link: string) {
    setState({ step: 'done' })
    location.assign(link)
  }

  function openHeld({ link, until }: HeldLink) {
    if (Date.now() < until) follow(link)
    else expire()
  }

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
    const until = Date.now() + LINK_MS
    try {
      const { code } = await post<{ code: string }>('/app/code')
      const link = linkTo(request, code)
      if (navigator.userActivation?.isActive ?? true) follow(link)
      else setState((now) => (now.step === 'ready' ? { ...now, held: { link, until } } : now))
    } catch (failure) {
      if (!(failure instanceof SignInError) || failure.status !== 401) throw failure
      expire()
    }
  }

  const signIn: SignInActions = {
    view,
    show,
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

  return { state, signIn, open: () => (held ? openHeld(held) : attempt(openApp)) }
}
