import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useCallback, useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { SignInPanel, type SignInState } from '../account/SignIn'
import { useT } from '../language'
import { useRead } from '../read'
import { useSync } from '../sync/context'
import { useSyncView, type SyncView } from '../sync/controller'

/** "Synced · 3 minutes ago", following the clock. */
function useSince(at: number | null): string | null {
  const t = useT()
  const intl = useIntl()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  if (at === null) return null
  const seconds = Math.round((at - now) / 1000)
  if (seconds > -60) return t('sync.justNow')
  const minutes = Math.round(seconds / 60)
  if (minutes > -60) return intl.formatRelativeTime(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours > -24) return intl.formatRelativeTime(hours, 'hour')
  return intl.formatRelativeTime(Math.round(hours / 24), 'day')
}

/** The status line under the account's name. */
function statusLine(view: SyncView, since: string | null, t: ReturnType<typeof useT>): string {
  switch (view.state) {
    case 'syncing':
      return t('sync.syncing')
    case 'offline':
      return t('sync.offline')
    case 'blocked':
      return t('sync.blocked')
    case 'failed':
      return t('sync.failed')
    case 'signedOut':
      return t(view.expired ? 'sync.signInAgain' : 'sync.signedOut')
  }
  if (view.phase === 'conflicts') return t('sync.conflicts')
  if (view.phase === 'awaitingReview') return t('sync.toReview')
  if (view.pending > 0) return t('sync.waiting', { count: view.pending })
  return since ? t('sync.synced', { when: since }) : t('sync.notYet')
}

/**
 * The sidebar's footer: who is signed in, and how sync stands (14). Clicking it signs in, opens
 * what's waiting (conflicts, changes to review), or syncs now.
 */
export function AccountStatus() {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [signingIn, setSigningIn] = useState(false)
  // While a ceremony runs, the dialog stays: by its end the browser may be signed in.
  const [ceremony, setCeremony] = useState(false)
  const onSignInState = useCallback((state: SignInState) => setCeremony(state.busy), [])
  const signedIn = Boolean(account?.userId)
  const name = account?.name || t('shell.device')
  const line = signedIn
    ? statusLine(
        view.state === 'signedOut' && !view.expired ? { ...view, state: 'idle' } : view,
        since,
        t,
      )
    : account?.offline && !account.libraryUserId
      ? t('sync.thisDeviceOnly')
      : t('sync.signedOut')
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'

  const onClick = () => {
    if (!signedIn || view.expired) setSigningIn(true)
    else if (view.phase === 'conflicts') sync.show({ kind: 'conflicts' })
    else if (view.phase === 'awaitingReview') sync.show({ kind: 'awaitingReview' })
    else void sync.syncNow()
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        title={view.reason ?? (signedIn ? t('sync.now') : t('sync.signedOut'))}
        className="mt-2 flex items-center gap-2.5 rounded-nav border-t border-line px-2.5 pt-2.5 pb-1 text-start hover:bg-pane"
      >
        {account?.image ? (
          <img src={account.image} alt="" className="size-[26px] shrink-0 rounded-full" />
        ) : (
          <span
            aria-hidden
            className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-brand-soft-2 text-[11.5px] font-semibold text-brand-text"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="flex min-w-0 flex-col leading-tight">
          <span dir="auto" className="truncate text-[13px] font-medium">
            {name}
          </span>
          <span className={warn ? 'text-[11.5px] text-amber' : 'text-[11.5px] text-ink-4'}>
            {line}
          </span>
        </span>
      </button>
      <Dialog open={signingIn} onOpenChange={(open) => !ceremony && setSigningIn(open)}>
        <DialogContent className="max-w-md" showCloseButton={!ceremony}>
          <DialogHeader>
            <DialogTitle>{t('signIn.title')}</DialogTitle>
            <DialogDescription>{t('signIn.body')}</DialogDescription>
          </DialogHeader>
          {signingIn && <SignInPanel onDone={() => setSigningIn(false)} onState={onSignInState} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
