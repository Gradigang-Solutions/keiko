import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { useCallback, useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { switchAccount } from '../account/flow'
import { SignInPanel, type SignInState } from '../account/SignIn'
import { useDevice } from '../deviceContext'
import type { Library } from '../libraries'
import { useT } from '../language'
import { useRead } from '../read'
import { useSync } from '../sync/context'
import { useSyncView, type SyncView } from '../sync/controller'

/** "Synced · 3 minutes ago", following the clock. */
export function useSince(at: number | null): string | null {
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
export function statusLine(
  view: SyncView,
  since: string | null,
  t: ReturnType<typeof useT>,
): string {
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

/** An account's picture, or its initial. */
export function Avatar({ name, image }: { name: string; image: string | null | undefined }) {
  return image ? (
    <img src={image} alt="" className="size-[26px] shrink-0 rounded-full" />
  ) : (
    <span
      aria-hidden
      className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-brand-soft-2 text-[11.5px] font-semibold text-brand-text"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

/**
 * The sidebar's footer: who is signed in, and how sync stands (14). It opens the account menu:
 * the action sync calls for (sync now, sign in, what's waiting), the other accounts with a
 * library on this device to switch to, adding an account, and signing out.
 */
export function AccountStatus({
  variant = 'sidebar',
}: {
  /** Where it shows: the sidebar's footer, the phone's top bar (the avatar), More's account row. */
  variant?: 'sidebar' | 'avatar' | 'row'
}) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [others, setOthers] = useState<Library[]>([])
  const [dialog, setDialog] = useState<null | 'signIn' | 'add'>(null)
  const signedIn = Boolean(account?.userId)
  const name = account?.name || device.library.profile?.name || t('shell.device')
  const line = signedIn
    ? statusLine(
        view.state === 'signedOut' && !view.expired ? { ...view, state: 'idle' } : view,
        since,
        t,
      )
    : account?.offline && device.library.accountId === null
      ? t('sync.thisDeviceOnly')
      : t('sync.signedOut')
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'

  const loadOthers = () => {
    device.registry
      .list()
      .then((libraries) => setOthers(libraries.filter((l) => l.id !== device.library.id)))
      .catch(() => {})
  }

  /** What sync calls for now: signing in, what's waiting, or syncing. */
  const primary: { label: string; run: () => void } =
    !signedIn || view.expired
      ? {
          label: t(view.expired ? 'sync.signInAgain' : 'sync.signedOut'),
          run: () => setDialog('signIn'),
        }
      : view.phase === 'conflicts'
        ? { label: t('sync.conflicts'), run: () => sync.show({ kind: 'conflicts' }) }
        : view.phase === 'awaitingReview'
          ? { label: t('sync.toReview'), run: () => sync.show({ kind: 'awaitingReview' }) }
          : { label: t('sync.now'), run: () => void sync.syncNow() }

  const signOut = () => {
    device.bus
      .execute('account.signOut', undefined, { confirmed: true })
      .then(() => sync.accountChanged())
      .catch((error: unknown) => console.error(error))
  }

  return (
    <>
      <DropdownMenu onOpenChange={(open) => open && loadOthers()}>
        <DropdownMenuTrigger asChild>
          {variant === 'avatar' ? (
            <button
              type="button"
              aria-label={`${name} · ${line}`}
              title={view.reason ?? undefined}
              className="relative rounded-full"
            >
              <Avatar name={name} image={account?.image ?? device.library.profile?.image} />
              {warn && (
                <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full border border-surface bg-amber" />
              )}
            </button>
          ) : (
            <button
              type="button"
              title={view.reason ?? undefined}
              className={
                variant === 'row'
                  ? 'flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-start'
                  : 'mt-2 flex items-center gap-2.5 rounded-nav border-t border-line px-2.5 pt-2.5 pb-1 text-start hover:bg-pane'
              }
            >
              <Avatar name={name} image={account?.image ?? device.library.profile?.image} />
              <span className="flex min-w-0 flex-col leading-tight">
                <span dir="auto" className="truncate text-[13px] font-medium">
                  {name}
                </span>
                <span className={warn ? 'text-[11.5px] text-amber' : 'text-[11.5px] text-ink-4'}>
                  {line}
                </span>
              </span>
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={variant === 'sidebar' ? 'top' : 'bottom'}
          align={variant === 'avatar' ? 'end' : 'start'}
          className="w-64"
        >
          <DropdownMenuItem onSelect={primary.run}>{primary.label}</DropdownMenuItem>
          {others.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11.5px] font-medium text-ink-4">
                {t('switcher.accounts')}
              </DropdownMenuLabel>
              {others.map((library) => {
                const label = library.profile?.name ?? t('switcher.withoutAccount')
                return (
                  <DropdownMenuItem
                    key={library.id}
                    onSelect={() =>
                      void switchAccount(device, library).catch((error: unknown) =>
                        console.error(error),
                      )
                    }
                  >
                    <Avatar name={label} image={library.profile?.image} />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span dir="auto" className="truncate">
                        {label}
                      </span>
                      {library.profile?.email && (
                        <span dir="auto" className="truncate text-[11.5px] text-ink-4">
                          {library.profile.email}
                        </span>
                      )}
                    </span>
                  </DropdownMenuItem>
                )
              })}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDialog('add')}>
            {t('switcher.addAccount')}
          </DropdownMenuItem>
          {signedIn && (
            <DropdownMenuItem onSelect={signOut}>{t('switcher.signOut')}</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <SignInDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  )
}

/**
 * Signing in over the screen: to the open library's account (`signIn`), or another one (`add`).
 * While a ceremony runs it stays: by its end the browser may be signed in.
 */
export function SignInDialog({
  mode,
  onClose,
}: {
  mode: null | 'signIn' | 'add'
  onClose: () => void
}) {
  const t = useT()
  const [ceremony, setCeremony] = useState(false)
  const onSignInState = useCallback((state: SignInState) => setCeremony(state.busy), [])
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !ceremony && !open && onClose()}>
      <DialogContent className="max-w-md" showCloseButton={!ceremony}>
        <DialogHeader>
          <DialogTitle>{t(mode === 'add' ? 'switcher.addTitle' : 'signIn.title')}</DialogTitle>
          <DialogDescription>
            {t(mode === 'add' ? 'switcher.addBody' : 'signIn.body')}
          </DialogDescription>
        </DialogHeader>
        {mode !== null && <SignInPanel onDone={onClose} onState={onSignInState} />}
      </DialogContent>
    </Dialog>
  )
}
