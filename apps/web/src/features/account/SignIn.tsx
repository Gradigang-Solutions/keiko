import type { SignedInAccount } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Label } from '@keiko/ui-web/components/label'
import { toast } from '@keiko/ui-web/components/sonner'
import { KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  hasPasskeys,
  providers as loadProviders,
  recover,
  signInUnderway,
  signInWithPasskey,
  signInWithProvider,
  signUpWithPasskey,
  type Provider,
} from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { askName } from './nameStep'
import { useT } from '@/lib/language'
import { useSync } from '@/lib/syncContext'
import { reloadIntoSplash } from '@/lib/splash'
import { isAnotherLibrary, routeSignIn } from './flow'
import { providerStyle } from './providerIcons'
import { showRecoveryKey } from './recoveryKey'

export const providerNames: Record<Provider, string> = {
  google: 'Google',
  github: 'GitHub',
  discord: 'Discord',
}

const message = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure))

type View = 'main' | 'recover'

/** Where the panel is: its step, and whether a ceremony runs (it can't be left then). */
export interface SignInState {
  view: View
  busy: boolean
}

/** The sign-in card's buttons, as the mockup draws them (O1). */
const cardButton = 'h-[46px] w-full rounded-[11px] text-[15px]'

/**
 * Signing in (13 · O1): a passkey, the providers set up on the server, a new account with a
 * passkey alone, and recovery with a recovery key.
 */
export function SignInPanel({
  onDone,
  onState,
}: {
  onDone?: () => void
  onState?: (state: SignInState) => void
}) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const [view, setView] = useState<View>('main')
  const [busy, setBusy] = useState(false)
  useEffect(() => onState?.({ view, busy }), [view, busy, onState])
  const [error, setError] = useState<string | null>(null)
  const passkeys = hasPasskeys()
  const [available, setAvailable] = useState<Provider[]>([])
  const [recoveryKey, setRecoveryKey] = useState('')

  useEffect(() => {
    loadProviders()
      .then(setAvailable)
      .catch(() => {})
  }, [])

  /**
   * The account a ceremony ended with goes to its library (`routeSignIn`): this one, recorded at
   * once, then synced (or attached by choice); or another, which the app reloads into (now, or
   * after `reload: false`, the caller's). Where it went; null when refused (its error shows).
   */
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
      setError(isAnotherLibrary(failure) ? t('signIn.anotherLibrary') : message(failure))
      return null
    }
  }

  /**
   * A passkey sign-up or recovery: the account goes to its library, then its new recovery key is
   * shown by the app until saved, and only then does the app reload into another library. The
   * key shows even when the account was refused: it's the only key that account has now.
   */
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
    // The warning stays a moment before the app reloads into the account's library.
    if (where === 'elsewhere') setTimeout(() => reloadIntoSplash(), 4000)
  }

  /** Runs a ceremony; null (cancelled) leaves the panel as it was. */
  async function attempt<T>(
    ceremony: () => Promise<T | null>,
    then: (result: T) => Promise<unknown> | void,
  ) {
    if (!navigator.onLine) return setError(t('signIn.needsConnection'))
    setBusy(true)
    setError(null)
    try {
      const result = await ceremony()
      if (result !== null) await then(result)
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  if (view === 'recover') {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void attempt(() => recover(recoveryKey.trim()), completeWithKey)
        }}
      >
        <div className="flex flex-col gap-1.5">
          <h2 className="font-serif text-2xl">{t('recover.title')}</h2>
          <p className="text-ink-3">{t('recover.body')}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recovery-key">{t('recover.field')}</Label>
          <Input
            id="recovery-key"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            value={recoveryKey}
            onChange={(event) => setRecoveryKey(event.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="text-[13px] text-red">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || recoveryKey.trim() === ''}>
            {t('recover.submit')}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setView('main')}>
            {t('recover.back')}
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-2.5">
      {passkeys && (
        <Button
          className={cardButton}
          disabled={busy}
          onClick={() => void attempt(() => signInWithPasskey(), complete)}
        >
          <KeyRound />
          {busy ? t('signIn.waiting') : t('signIn.passkey')}
        </Button>
      )}
      {available.map((provider) => {
        const { icon: Icon, tint } = providerStyle[provider]
        return (
          <Button
            key={provider}
            variant="outline"
            className={`${cardButton} ${tint}`}
            disabled={busy}
            onClick={() =>
              void attempt(
                () => signInWithProvider(provider).then(() => null),
                () => {},
              )
            }
          >
            <Icon />
            {t('signIn.provider', { provider: providerNames[provider] })}
          </Button>
        )
      })}
      {passkeys && !signInUnderway() && (
        <>
          <div className="my-1.5 flex items-center gap-3 text-[12px] text-ink-4">
            <span className="h-px flex-1 bg-line-soft" />
            {t('signIn.or')}
            <span className="h-px flex-1 bg-line-soft" />
          </div>
          <Button
            variant="outline"
            className={cardButton}
            disabled={busy}
            onClick={() =>
              void attempt(signUpWithPasskey, async (result) => {
                await completeWithKey(result)
                askName(result.account.userId)
              })
            }
          >
            {t('signIn.createPasskey')}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-red">
          {error}
        </p>
      )}
      {passkeys && (
        <button
          type="button"
          className="mt-1.5 self-center text-[13px] text-brand-text underline-offset-4 hover:underline"
          disabled={busy}
          onClick={() => {
            setError(null)
            setView('recover')
          }}
        >
          {t('signIn.lost')}
        </button>
      )}
    </div>
  )
}

/**
 * The first screen of a device with no account and no choice made yet (13 · O1). "Use offline"
 * shows on the sign-in buttons, never while a ceremony runs: by its end the browser may be
 * signed in.
 */
export function SignInPage() {
  const t = useT()
  const [state, setState] = useState<SignInState>({ view: 'main', busy: false })
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-12">
      <div className="flex w-full max-w-[440px] flex-col gap-7">
        <div className="flex flex-col items-center gap-4 text-center">
          <div
            aria-hidden
            className="flex size-11 items-center justify-center rounded-[11px] bg-brand font-logo text-2xl leading-none font-semibold text-[#FAFAF8]"
          >
            稽
          </div>
          <h1 className="font-serif text-[34px] leading-[1.1] tracking-[-0.015em]">
            {t('signIn.headline')}
          </h1>
          <p className="text-[15px] text-ink-3">{t('signIn.promise')}</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-[22px] shadow-[0_12px_40px_rgba(20,20,30,0.06)]">
          <SignInPanel onState={setState} />
        </div>
        {state.view === 'main' && !state.busy && <OfflineLink />}
      </div>
    </div>
  )
}

/** Under the card: going on without an account (O1's footer). */
function OfflineLink() {
  const t = useT()
  const device = useDevice()
  return (
    <button
      type="button"
      className="self-center text-[13.5px] text-ink-3 underline-offset-4 hover:text-ink-1 hover:underline"
      onClick={() => void device.bus.execute('account.useOffline')}
    >
      {t('signIn.offline')}
    </button>
  )
}
