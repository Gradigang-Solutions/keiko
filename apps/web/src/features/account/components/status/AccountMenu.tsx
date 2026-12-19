import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@keiko/ui-web/components/dropdown-menu'
import { Settings, UserPlus, type LucideIcon } from 'lucide-react'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel, type Library } from '@/shared/lib/account/library'
import { Avatar } from '../Avatar'
import type { StatusVariant } from './StatusTrigger'

export interface MenuAction {
  label: string
  icon: LucideIcon
  run: () => void
}

export function AccountMenu({
  variant,
  primary,
  others,
  onAdd,
}: {
  variant: StatusVariant
  primary: MenuAction
  others: Library[]
  onAdd: () => void
}) {
  const t = useT()
  const device = useDevice()
  const run = useRun()
  return (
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

function MenuIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="flex w-[26px] shrink-0 justify-center">
      <Icon />
    </span>
  )
}
