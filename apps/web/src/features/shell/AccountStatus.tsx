import { cn } from 'cn'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { LogIn, RefreshCw, TriangleAlert, UserCog, UserPlus, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { SignInDialog, switchAccount } from '@/features/account'
import { useDevice } from '@/lib/deviceContext'
import { libraryLabel, type Library } from '@/lib/libraries'
import { useOpenLibrary } from '@/lib/openLibrary'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { statusLine, syncShare, useSince, useSyncView } from '@/features/sync'
import { useFormat } from '@/lib/format'
import { useSync } from '@/lib/syncContext'
import { Avatar } from '@/components/Avatar'

function MenuIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="flex w-[26px] shrink-0 justify-center">
      <Icon />
    </span>
  )
}

export function AccountStatus({
  variant = 'sidebar',
}: {
  /** `rail` keeps the footer's height with its text invisible, so the rows above stay put. */
  variant?: 'sidebar' | 'rail' | 'avatar' | 'row'
}) {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const account = useQuery('account.get', undefined)
  const [others, setOthers] = useState<Library[]>([])
  const [dialog, setDialog] = useState<null | 'signIn' | 'add'>(null)
  const signedIn = Boolean(account?.userId)
  const library = useOpenLibrary()
  const name = account?.name || libraryLabel(library, t('library.unnamed'))
  const line = signedIn
    ? statusLine(
        view.state === 'signedOut' && !view.expired ? { ...view, state: 'idle' } : view,
        since,
        t,
        format.number,
      )
    : account?.offline && library.accountId === null
      ? t('sync.thisDeviceOnly')
      : t('sync.signedOut')
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'
  const share = signedIn ? syncShare(view) : null
  const busy = signedIn && (view.state === 'syncing' || view.watching || view.media !== null)

  const loadOthers = () => {
    device.registry
      .list()
      .then((libraries) => setOthers(libraries.filter((l) => l.id !== device.library.id)))
      .catch(() => {})
  }

  const primary: { label: string; icon: LucideIcon; run: () => void } =
    !signedIn || view.expired
      ? {
          label: t(view.expired ? 'sync.signInAgain' : 'sync.signedOut'),
          icon: LogIn,
          run: () => setDialog('signIn'),
        }
      : view.phase === 'replaced'
        ? {
            label: t('sync.replaced'),
            icon: TriangleAlert,
            run: () => sync.show({ kind: 'replaced', count: view.pending }),
          }
        : { label: t('sync.now'), icon: RefreshCw, run: () => void sync.syncNow({ asked: true }) }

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
              <Avatar name={name} image={account?.image ?? library.profile?.image} />
              {warn ? (
                <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full border border-surface bg-amber" />
              ) : (
                busy && (
                  <span className="absolute -end-0.5 -top-0.5 size-2 animate-pulse rounded-full border border-surface bg-brand" />
                )
              )}
            </button>
          ) : (
            <button
              type="button"
              aria-label={variant === 'rail' ? `${name} · ${line}` : undefined}
              title={
                variant === 'rail' ? `${name} · ${view.reason ?? line}` : (view.reason ?? undefined)
              }
              className={
                variant === 'row'
                  ? 'flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-start'
                  : cn(
                      'mt-2 flex items-center gap-2.5 rounded-nav border-t border-line px-2.5 pt-2.5 pb-1 text-start hover:bg-pane',
                      variant === 'rail' && 'w-full justify-center gap-0 px-0',
                    )
              }
            >
              <span className="relative flex">
                <Avatar name={name} image={account?.image ?? library.profile?.image} />
                {variant === 'rail' &&
                  (warn ? (
                    <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full border border-surface bg-amber" />
                  ) : (
                    busy && (
                      <span className="absolute -end-0.5 -top-0.5 size-2 animate-pulse rounded-full border border-surface bg-brand" />
                    )
                  ))}
              </span>
              <span
                className={cn(
                  'flex min-w-0 flex-1 flex-col leading-tight',
                  variant === 'rail' && 'invisible w-0 flex-none overflow-hidden',
                )}
              >
                <span dir="auto" className="truncate text-[13px] font-medium">
                  {name}
                </span>
                <span
                  className={
                    warn ? 'truncate text-[11.5px] text-amber' : 'truncate text-[11.5px] text-ink-4'
                  }
                >
                  {line}
                </span>
                {share !== null && (
                  <span className="mt-1 block h-0.5 overflow-hidden rounded-full bg-line">
                    <span
                      className="block h-full bg-brand transition-[width] duration-300"
                      style={{ width: `${Math.round(share * 100)}%` }}
                    />
                  </span>
                )}
              </span>
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={variant === 'sidebar' || variant === 'rail' ? 'top' : 'bottom'}
          align={variant === 'avatar' ? 'end' : 'start'}
          className="w-64"
        >
          <DropdownMenuItem onSelect={primary.run}>
            <MenuIcon icon={primary.icon} />
            {primary.label}
          </DropdownMenuItem>
          {others.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11.5px] font-medium text-ink-4">
                {t('switcher.accounts')}
              </DropdownMenuLabel>
              {others.map((other) => {
                const label = libraryLabel(other, t('library.unnamed'))
                return (
                  <DropdownMenuItem
                    key={other.id}
                    onSelect={() =>
                      void switchAccount(device, other).catch((error: unknown) =>
                        console.error(error),
                      )
                    }
                  >
                    <Avatar name={label} image={other.profile?.image} />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span dir="auto" className="truncate">
                        {label}
                      </span>
                      {other.accountId === null ? (
                        <span className="truncate text-[11.5px] text-ink-4">
                          {t('sync.thisDeviceOnly')}
                        </span>
                      ) : (
                        other.profile?.email && (
                          <span dir="auto" className="truncate text-[11.5px] text-ink-4">
                            {other.profile.email}
                          </span>
                        )
                      )}
                    </span>
                  </DropdownMenuItem>
                )
              })}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDialog('add')}>
            <MenuIcon icon={UserPlus} />
            {t('switcher.addAccount')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              void device.bus
                .execute('nav.settings.open', { section: 'sync' })
                .catch((error: unknown) => console.error(error))
            }
          >
            <MenuIcon icon={UserCog} />
            {t('switcher.manage')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SignInDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  )
}
