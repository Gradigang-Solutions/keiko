import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { Settings, UserPlus, type LucideIcon } from 'lucide-react'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel, type Library } from '@/shared/lib/account/library'
import { Meter } from '@/shared/ui/figures/Meter'
import { Avatar } from '../Avatar'
import { MenuIcon } from './MenuIcon'
import { MenuNotice, type MenuMessage } from './MenuNotice'
import { UpdateNotice } from './UpdateNotice'
import type { StatusShown, StatusVariant } from './StatusTrigger'

export interface MenuAction {
  label: string
  icon: LucideIcon
  run: () => void
}

export function AccountMenu({
  variant,
  shown,
  version,
  update,
  network,
  primary,
  others,
  onAdd,
}: {
  variant: StatusVariant
  shown: StatusShown
  version: MenuMessage | null
  update: string | null
  network: MenuMessage | null
  primary: MenuAction
  others: Library[]
  onAdd: () => void
}) {
  const t = useT()
  const device = useDevice()
  const run = useRun()
  const outlined = shown.outline?.tone === 'warn'
  return (
    <DropdownMenuContent
      side={variant === 'sidebar' || variant === 'rail' ? 'top' : 'bottom'}
      align={variant === 'avatar' ? 'end' : 'start'}
      className="w-64"
    >
      {shown.line !== version?.title && (
        <DropdownMenuLabel className="text-caption font-normal text-ink-3">
          <span className={cn('block tabular-nums', shown.warn && 'text-amber')}>{shown.line}</span>
          {shown.reason && <span className="block text-ink-4">{shown.reason}</span>}
          {shown.share !== null && (
            <Meter value={shown.share} fill="bg-brand" round="full" className="mt-1.5" />
          )}
        </DropdownMenuLabel>
      )}
      {network && <MenuNotice message={network} warn />}
      {version &&
        (update ? (
          <UpdateNotice version={update} message={version} warn={outlined} />
        ) : (
          <MenuNotice message={version} warn={outlined} />
        ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={primary.run}>
        <MenuIcon icon={primary.icon} />
        {primary.label}
      </DropdownMenuItem>
      {others.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-caption font-medium text-ink-4">
            {t('switcher.accounts')}
          </DropdownMenuLabel>
          {others.map((other) => {
            const label = libraryLabel(other, t('library.unnamed'))
            return (
              <DropdownMenuItem
                key={other.id}
                onSelect={() =>
                  void switchAccount(device, other).catch((error: unknown) =>
                    reportFailure(t, error),
                  )
                }
              >
                <Avatar name={label} image={other.profile?.image} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span dir="auto" className="truncate">
                    {label}
                  </span>
                  {other.accountId === null ? (
                    <span className="truncate text-caption text-ink-4">
                      {t('sync.thisDeviceOnly')}
                    </span>
                  ) : (
                    other.profile?.email && (
                      <span dir="auto" className="truncate text-caption text-ink-4">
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
      {others.length === 0 && <DropdownMenuSeparator />}
      <DropdownMenuItem onSelect={onAdd}>
        <MenuIcon icon={UserPlus} />
        {t('switcher.addAccount')}
      </DropdownMenuItem>
      {variant !== 'sidebar' && variant !== 'rail' && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => run('nav.settings.open')}>
            <MenuIcon icon={Settings} />
            {t('screen.settings')}
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  )
}
