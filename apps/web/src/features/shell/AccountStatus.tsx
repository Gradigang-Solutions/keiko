import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { useState } from 'react'
import { SignInDialog, switchAccount } from '@/features/account'
import { useDevice } from '@/lib/deviceContext'
import type { Library } from '@/lib/libraries'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { statusLine, useSince, useSyncView } from '@/features/sync'
import { useSync } from '@/lib/syncContext'
import { Avatar } from '@/components/Avatar'

/**
 * The sidebar's footer: who is signed in, and how sync stands (14). It opens the account menu:
 * the action sync calls for (sync now, sign in, what's waiting), the other accounts with a
 * library on this device to switch to, and adding an account. Signing out is in Settings, where
 * it says what it does.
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
          : { label: t('sync.now'), run: () => void sync.syncNow({ asked: true }) }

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
        </DropdownMenuContent>
      </DropdownMenu>
      <SignInDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  )
}
