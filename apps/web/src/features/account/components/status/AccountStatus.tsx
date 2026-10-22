import { DropdownMenu, DropdownMenuTrigger } from '@keiko/ui-web/components/dropdown-menu'
import { LogIn, RefreshCw, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useAccount } from '../../hooks/useAccount'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel, type Library } from '@/shared/lib/account/library'
import { useOpenLibrary } from '../../hooks/useOpenLibrary'
import { useSync } from '@/shared/hooks/sync/useSync'
import { statusLine, syncShare } from '@/shared/lib/sync/status'
import { useSince } from '@/shared/hooks/sync/useSince'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import { SignInDialog } from '../signIn/SignInDialog'
import { AccountMenu, type MenuAction } from './AccountMenu'
import { StatusTrigger, type StatusShown, type StatusVariant } from './StatusTrigger'

export function AccountStatus({ variant = 'sidebar' }: { variant?: StatusVariant }) {
  const device = useDevice()
  const [others, setOthers] = useState<Library[]>([])
  const [dialog, setDialog] = useState<null | 'signIn' | 'add'>(null)
  const { shown, primary } = useAccountStatus(() => setDialog('signIn'))
  const loadOthers = () => {
    device.registry
      .list()
      .then((libraries) => setOthers(libraries.filter((l) => l.id !== device.library.id)))
      .catch(() => {})
  }
  return (
    <>
      <DropdownMenu onOpenChange={(open) => open && loadOthers()}>
        <DropdownMenuTrigger asChild>
          <StatusTrigger variant={variant} shown={shown} />
        </DropdownMenuTrigger>
        <AccountMenu
          variant={variant}
          primary={primary}
          others={others}
          onAdd={() => setDialog('add')}
        />
      </DropdownMenu>
      <SignInDialog mode={dialog} onClose={() => setDialog(null)} />
    </>
  )
}

function useAccountStatus(signIn: () => void): { shown: StatusShown; primary: MenuAction } {
  const t = useT()
  const format = useFormat()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const { account, signedIn } = useAccount()
  const library = useOpenLibrary()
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
  const shown: StatusShown = {
    name: account?.name || libraryLabel(library, t('library.unnamed')),
    image: account?.image ?? library.profile?.image,
    line,
    reason: view.reason,
    warn: view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts',
    busy: signedIn && (view.state === 'syncing' || view.watching || view.media !== null),
    share: signedIn ? syncShare(view) : null,
  }
  const primary: MenuAction =
    !signedIn || view.expired
      ? { label: t(view.expired ? 'sync.signInAgain' : 'sync.signedOut'), icon: LogIn, run: signIn }
      : view.phase === 'replaced'
        ? {
            label: t('sync.replaced'),
            icon: TriangleAlert,
            run: () => sync.show({ kind: 'replaced', count: view.pending }),
          }
        : { label: t('sync.now'), icon: RefreshCw, run: () => void sync.syncNow({ asked: true }) }
  return { shown, primary }
}
