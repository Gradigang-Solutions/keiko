import { LogIn, RefreshCw, TriangleAlert, Wifi } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel } from '@/shared/lib/account/library'
import { shell } from '@/shared/lib/native/shell'
import { useSync } from '@/shared/hooks/sync/useSync'
import { statusLabel, statusLine, syncShare } from '@/shared/lib/sync/status'
import { useSince } from '@/shared/hooks/sync/useSince'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import { versionNotice } from '@/shared/lib/sync/versionNotice'
import type { SyncView } from '@/shared/lib/sync/view'
import type { MenuAction } from '../components/status/AccountMenu'
import type { MenuMessage } from '../components/status/MenuNotice'
import type { StatusShown } from '../components/status/StatusTrigger'
import { onVersionSeen, seenVersion } from '../lib/seenVersion'
import { useAccount } from './useAccount'
import { useOpenLibrary } from './useOpenLibrary'
import { useVersionMessage } from './useVersionMessage'

type Notice = ReturnType<typeof versionNotice>

export function useAccountStatus(signIn: () => void): {
  shown: StatusShown
  version: MenuMessage | null
  network: MenuMessage | null
  update: string | null
  primary: MenuAction
  signedIn: boolean
} {
  const sync = useSync()
  const view = useSyncView(sync)
  const notice = versionNotice(view, useSyncExternalStore(onVersionSeen, seenVersion))
  const messageOf = useVersionMessage()
  const version = notice && messageOf(notice)
  const account = useAccount()
  const { signedIn } = account
  const shown = useShown({ view, notice, version, account })
  const primary = usePrimaryAction(view, signedIn, signIn)
  const network = useNetworkMessage(signedIn && view.state === 'offline' ? view.localNetwork : null)
  const update = notice?.kind === 'update' ? notice.version : null
  return { shown, version, network, update, primary, signedIn }
}

function useShown({
  view,
  notice,
  version,
  account: { account, signedIn },
}: {
  view: SyncView
  notice: Notice
  version: MenuMessage | null
  account: ReturnType<typeof useAccount>
}): StatusShown {
  const t = useT()
  const format = useFormat()
  const refused = notice !== null && notice.kind !== 'update'
  const library = useOpenLibrary()
  const current = shownView(view)
  const local = Boolean(account?.offline) && library.accountId === null
  const lines = useStatusLines(current, signedIn, local)
  const share = signedIn ? syncShare(current) : null
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'
  return {
    name: account?.name || libraryLabel(library, t('library.unnamed')),
    image: account?.image ?? library.profile?.image,
    ...lines,
    percent: share === null ? null : format.percent(share),
    reason: refused ? null : view.reason,
    warn,
    busy: signedIn && (view.state === 'syncing' || view.watching || view.media !== null),
    share,
    outline: outlineOf(notice, version, warn),
  }
}

const shownView = (view: SyncView): SyncView =>
  view.state === 'signedOut' && !view.expired ? { ...view, state: 'idle' } : view

function useStatusLines(
  view: SyncView,
  signedIn: boolean,
  local: boolean,
): Pick<StatusShown, 'line' | 'label'> {
  const t = useT()
  const format = useFormat()
  const since = useSince(view.lastSyncedAt)
  if (signedIn)
    return { line: statusLine(view, since, t, format.number), label: statusLabel(view, since, t) }
  const line = t(local ? 'sync.thisDeviceOnly' : 'sync.signedOut')
  return { line, label: line }
}

function outlineOf(
  notice: Notice,
  version: MenuMessage | null,
  warn: boolean,
): StatusShown['outline'] {
  if (!notice || !version) return null
  if (notice.kind !== 'update') return { tone: 'warn', meaning: version.title }
  return notice.unseen && !warn ? { tone: 'update', meaning: version.title } : null
}

function usePrimaryAction(view: SyncView, signedIn: boolean, signIn: () => void): MenuAction {
  const t = useT()
  const sync = useSync()
  if (!signedIn || view.expired)
    return {
      label: t(view.expired ? 'sync.signInAgain' : 'sync.signedOut'),
      icon: LogIn,
      run: signIn,
    }
  if (view.phase === 'replaced')
    return {
      label: t('sync.replaced'),
      icon: TriangleAlert,
      run: () => sync.show({ kind: 'replaced', count: view.pending }),
    }
  return { label: t('sync.now'), icon: RefreshCw, run: () => void sync.syncNow({ asked: true }) }
}

function useNetworkMessage(closed: SyncView['localNetwork']): MenuMessage | null {
  const t = useT()
  const sync = useSync()
  if (!closed) return null
  const openSettings = () =>
    void shell()
      ?.askLocalNetwork()
      .catch((error: unknown) => reportFailure(t, error))
  return {
    title: t('sync.localNetwork'),
    body: t('sync.localNetworkBody'),
    action:
      closed === 'ask'
        ? {
            label: t('sync.localNetworkAllow'),
            icon: Wifi,
            run: () => void sync.syncNow({ asked: true }),
          }
        : { label: t('settings.reminders.openSettings'), icon: Wifi, run: openSettings },
  }
}
