import { DropdownMenu, DropdownMenuTrigger } from '@keiko/ui-web/components/dropdown-menu'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import type { Library } from '@/shared/lib/account/library'
import { SignInDialog } from '../signIn/SignInDialog'
import { useAccountStatus } from '../../hooks/useAccountStatus'
import { markVersionSeen } from '../../lib/seenVersion'
import { AccountMenu } from './AccountMenu'
import { StatusTrigger, type StatusVariant } from './StatusTrigger'

export function AccountStatus({ variant = 'sidebar' }: { variant?: StatusVariant }) {
  const device = useDevice()
  const [others, setOthers] = useState<Library[]>([])
  const [dialog, setDialog] = useState<null | 'signIn' | 'add'>(null)
  const [open, setOpen] = useState(false)
  const { shown, version, network, update, primary } = useAccountStatus(() => setDialog('signIn'))
  useEffect(() => {
    if (open && update) markVersionSeen(update)
  }, [open, update])
  const loadOthers = () => {
    device.registry
      .list()
      .then((libraries) => setOthers(libraries.filter((l) => l.id !== device.library.id)))
      .catch(() => {})
  }
  return (
    <>
      <DropdownMenu
        onOpenChange={(next) => {
          setOpen(next)
          if (next) loadOthers()
        }}
      >
        <DropdownMenuTrigger asChild>
          <StatusTrigger variant={variant} shown={shown} />
        </DropdownMenuTrigger>
        <AccountMenu
          variant={variant}
          shown={shown}
          version={version}
          network={network}
          primary={primary}
          others={others}
          onAdd={() => setDialog('add')}
        />
      </DropdownMenu>
      <SignInDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  )
}
