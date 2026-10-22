import type { SignedInAccount } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { makeActive, type DeviceSession } from '@/lib/account/auth/sessions'
import { signInWithPasskey, signInWithProvider } from '@/lib/account/auth/startSignIn'
import type { Provider } from '@/lib/account/auth/authClient'
import { messageOf, useBusy } from '@/lib/device/errors'
import { answerApp, connectingApp, signedIn, signedQuery, type ConnectingApp } from './connecting'

export type ConnectStep =
  | { step: 'loading' }
  | { step: 'invalid' }
  | { step: 'signIn'; app: ConnectingApp }
  | { step: 'allow'; app: ConnectingApp; account: SignedInAccount; others: DeviceSession[] }
  | { step: 'leaving'; app: ConnectingApp; accepted: boolean }

/** Where connecting an app stands, and each answer the user can give. */
export function useConnect() {
  const [state, setState] = useState<ConnectStep>({ step: 'loading' })
  const [busy, during] = useBusy()
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const app = await connectingApp(signedQuery())
    if (!app) return setState({ step: 'invalid' })
    const who = await signedIn()
    setState(who ? { step: 'allow', app, ...who } : { step: 'signIn', app })
  }

  useEffect(() => {
    load().catch((failure: unknown) => {
      setError(messageOf(failure))
      setState({ step: 'invalid' })
    })
  }, [])

  function attempt(action: () => Promise<unknown>) {
    setError(null)
    return void during(action, (failure) => setError(messageOf(failure)))
  }

  return {
    state,
    busy,
    error,
    answer: (app: ConnectingApp, accepted: boolean) =>
      attempt(async () => {
        const next = await answerApp(signedQuery(), accepted)
        setState({ step: 'leaving', app, accepted })
        location.assign(next)
      }),
    switchTo: (session: DeviceSession) =>
      attempt(async () => {
        await makeActive(session.token)
        await load()
      }),
    passkey: () =>
      attempt(async () => {
        if (await signInWithPasskey()) await load()
      }),
    provider: (provider: Provider) =>
      attempt(() => signInWithProvider(provider, { returnTo: location.href })),
  }
}

export type Connect = ReturnType<typeof useConnect>
