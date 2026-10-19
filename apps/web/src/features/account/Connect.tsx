import { isUnnamed, type SignedInAccount } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { BookOpen, Inbox, KeyRound } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Avatar } from '@/components/Avatar'
import {
  answerApp,
  connectingApp,
  currentAccount,
  deviceSessions,
  hasPasskeys,
  makeActive,
  providers as loadProviders,
  signInWithPasskey,
  signInWithProvider,
  signOutOwed,
  type ConnectingApp,
  type DeviceSession,
  type Provider,
} from '@/lib/auth'
import { useT } from '@/lib/language'
import { providerStyle } from './providerIcons'
import { providerNames } from './SignIn'

/** Where the app sends the user to sign in and allow an app (Better Auth's login and consent page). */
export const CONNECT_PATH = '/connect'

type Step =
  | { step: 'loading' }
  | { step: 'invalid' }
  | { step: 'signIn'; app: ConnectingApp }
  | { step: 'allow'; app: ConnectingApp; account: SignedInAccount; others: DeviceSession[] }
  | { step: 'leaving'; app: ConnectingApp; accepted: boolean }

const message = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure))

/** The query the server signed, as it sent the browser here. */
const signedQuery = () => location.search.replace(/^\?/, '')

/** What this browser is signed in as now: the active account, and the others it holds. */
async function signedIn(): Promise<{ account: SignedInAccount; others: DeviceSession[] } | null> {
  const [sessions, active] = await Promise.all([
    deviceSessions().catch(() => []),
    currentAccount().catch(() => null),
  ])
  if (!active) return null
  const mine = sessions.find((session) => session.account.userId === active.userId)
  // Signed out on this device, the server not told yet: not to be used meanwhile.
  if (mine && signOutOwed(mine)) return null
  return {
    account: active,
    others: sessions.filter((session) => session !== mine && !signOutOwed(session)),
  }
}

/**
 * Connecting an app (an MCP client) to the account (server.md §3.3): the app sent the browser
 * here to sign in, then to allow it to read the library and propose changes. A page of its own,
 * with no library open: Keiko may well be open in another tab.
 */
export function ConnectPage() {
  const t = useT()
  const [state, setState] = useState<Step>({ step: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const app = await connectingApp(signedQuery())
    if (!app) return setState({ step: 'invalid' })
    const who = await signedIn()
    setState(who ? { step: 'allow', app, ...who } : { step: 'signIn', app })
  }

  useEffect(() => {
    load().catch((failure: unknown) => {
      setError(message(failure))
      setState({ step: 'invalid' })
    })
  }, [])

  /** Runs a step that asks the server; its failure shows under the buttons. */
  async function attempt(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  function answer(app: ConnectingApp, accepted: boolean) {
    void attempt(async () => {
      const next = await answerApp(signedQuery(), accepted)
      setState({ step: 'leaving', app, accepted })
      location.assign(next)
    })
  }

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
          <h1 className="font-serif text-[30px] leading-[1.15] tracking-[-0.015em]">
            {state.step === 'loading' || state.step === 'invalid'
              ? t('connect.title')
              : t('connect.titleApp', { app: state.app.name })}
          </h1>
          {(state.step === 'signIn' || state.step === 'allow') && state.app.site && (
            <p dir="ltr" className="text-[13px] text-ink-4">
              {hostOf(state.app.site)}
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-surface p-[22px] shadow-[0_12px_40px_rgba(20,20,30,0.06)]">
          {state.step === 'loading' && <p className="text-ink-3">{t('connect.loading')}</p>}
          {state.step === 'invalid' && (
            <p className="text-[14.5px] text-ink-2">{t('connect.invalid')}</p>
          )}
          {state.step === 'signIn' && (
            <SignInStep app={state.app} busy={busy} onAttempt={attempt} onSignedIn={load} />
          )}
          {state.step === 'allow' && (
            <div className="flex flex-col gap-5">
              <AccountRow
                account={state.account}
                others={state.others}
                busy={busy}
                onSwitch={(session) =>
                  void attempt(async () => {
                    await makeActive(session.token)
                    await load()
                  })
                }
              />
              <ul className="flex flex-col gap-3.5">
                <Permission icon={<BookOpen className="size-4" />}>{t('connect.read')}</Permission>
                <Permission icon={<Inbox className="size-4" />}>
                  {t('connect.propose', { app: state.app.name })}
                </Permission>
              </ul>
              <div className="flex flex-col gap-2">
                <Button
                  className="h-[46px] rounded-[11px] text-[15px]"
                  disabled={busy}
                  onClick={() => answer(state.app, true)}
                >
                  {t('connect.allow')}
                </Button>
                <Button
                  variant="ghost"
                  className="h-[42px] rounded-[11px]"
                  disabled={busy}
                  onClick={() => answer(state.app, false)}
                >
                  {t('dialog.cancel')}
                </Button>
              </div>
            </div>
          )}
          {state.step === 'leaving' && (
            <p className="text-[14.5px] text-ink-2">
              {state.accepted
                ? t('connect.allowed', { app: state.app.name })
                : t('connect.refused', { app: state.app.name })}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-[13px] text-red">
              {error}
            </p>
          )}
        </div>
        {state.step === 'allow' && (
          <p className="self-center text-center text-[13px] text-ink-3">{t('connect.later')}</p>
        )}
      </div>
    </div>
  )
}

/** A site's host, as the app gave it ("claude.ai"); the address itself when it isn't a URL. */
function hostOf(site: string) {
  try {
    return new URL(site).host
  } catch {
    return site
  }
}

function Permission({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 text-[14px] text-ink-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
        {icon}
      </span>
      <span className="pt-1">{children}</span>
    </li>
  )
}

/** The account the app connects to, and the browser's other accounts to use instead. */
function AccountRow({
  account,
  others,
  busy,
  onSwitch,
}: {
  account: SignedInAccount
  others: DeviceSession[]
  busy: boolean
  onSwitch: (session: DeviceSession) => void
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
        {t('connect.account')}
      </p>
      <div className="flex items-center gap-2.5 rounded-xl border border-line-soft px-3 py-2.5">
        <Avatar name={account.name} image={account.image} />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate text-[14px] font-medium">
            {isUnnamed(account) ? t('connect.yourAccount') : account.name}
          </span>
          {account.email && (
            <span dir="ltr" className="truncate text-start text-[12.5px] text-ink-3">
              {account.email}
            </span>
          )}
        </span>
      </div>
      {others.map((session) => (
        <button
          key={session.token}
          type="button"
          disabled={busy}
          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-start text-[13.5px] text-ink-3 hover:bg-pane"
          onClick={() => onSwitch(session)}
        >
          <Avatar name={session.account.name} image={session.account.image} />
          <span dir="auto" className="truncate">
            {isUnnamed(session.account)
              ? t('connect.useAnother')
              : t('connect.useInstead', { name: session.account.name })}
          </span>
        </button>
      ))}
    </div>
  )
}

/** Signing in first: a passkey, or a provider, which comes back to this page. */
function SignInStep({
  app,
  busy,
  onAttempt,
  onSignedIn,
}: {
  app: ConnectingApp
  busy: boolean
  onAttempt: (action: () => Promise<unknown>) => Promise<void>
  onSignedIn: () => Promise<void>
}) {
  const t = useT()
  const [available, setAvailable] = useState<Provider[]>([])
  useEffect(() => {
    loadProviders()
      .then(setAvailable)
      .catch(() => {})
  }, [])
  const button = 'h-[46px] w-full rounded-[11px] text-[15px]'
  return (
    <div className="flex flex-col gap-2.5">
      <p className="mb-1.5 text-[14.5px] text-ink-2">{t('connect.signIn', { app: app.name })}</p>
      {hasPasskeys() && (
        <Button
          className={button}
          disabled={busy}
          onClick={() =>
            void onAttempt(async () => {
              if (await signInWithPasskey()) await onSignedIn()
            })
          }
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
            className={`${button} ${tint}`}
            disabled={busy}
            onClick={() =>
              void onAttempt(() => signInWithProvider(provider, { returnTo: location.href }))
            }
          >
            <Icon />
            {t('signIn.provider', { provider: providerNames[provider] })}
          </Button>
        )
      })}
      <p className="mt-1.5 text-[13px] text-ink-3">{t('connect.noAccount')}</p>
      {hasPasskeys() && (
        <p className="text-[13px] text-ink-3">
          {t('connect.lostPasskey')}{' '}
          <a href="/" className="text-brand-text underline-offset-4 hover:underline">
            {t('connect.openKeiko')}
          </a>
        </p>
      )}
    </div>
  )
}
