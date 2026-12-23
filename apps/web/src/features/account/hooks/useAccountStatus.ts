import { LogIn, RefreshCw, TriangleAlert } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel } from '@/shared/lib/account/library'
import { useSync } from '@/shared/hooks/sync/useSync'
import { statusLabel, statusLine, syncShare } from '@/shared/lib/sync/status'
import { useSince } from '@/shared/hooks/sync/useSince'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import { versionNotice } from '@/shared/lib/sync/versionNotice'
import type { MenuAction } from '../components/status/AccountMenu'
import type { StatusShown } from '../components/status/StatusTrigger'
import { onVersionSeen, seenVersion } from '../lib/seenVersion'
import { useAccount } from './useAccount'
import { useOpenLibrary } from './useOpenLibrary'
import { useVersionMessage, type VersionMessage } from './useVersionMessage'

export function useAccountStatus(signIn: () => void): {
  shown: StatusShown
  version: VersionMessage | null
  update: string | null
  primary: MenuAction
  signedIn: boolean
} {
  const t = useT()
  const format = useFormat()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const notice = versionNotice(view, useSyncExternalStore(onVersionSeen, seenVersion))
  const messageOf = useVersionMessage()
  const version = notice && messageOf(notice)
  const refused = notice !== null && notice.kind !== 'update'
  const { account, signedIn } = useAccount()
  const library = useOpenLibrary()
  const current: typeof view =
    view.state === 'signedOut' && !view.expired ? { ...view, state: 'idle' } : view
  const signedOutLine =
    account?.offline && library.accountId === null ? t('sync.thisDeviceOnly') : t('sync.signedOut')
  const share = signedIn ? syncShare(current) : null
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'
  const unseen = notice?.kind === 'update' && notice.unseen && !warn
  const shown: StatusShown = {
    name: account?.name || libraryLabel(library, t('library.unnamed')),
    image: account?.image ?? library.profile?.image,
    line: signedIn ? statusLine(current, since, t, format.number) : signedOutLine,
    label: signedIn ? statusLabel(current, since, t) : signedOutLine,
    percent: share === null ? null : format.percent(share),
    reason: refused ? null : view.reason,
    warn,
    busy: signedIn && (view.state === 'syncing' || view.watching || view.media !== null),
    share,
    outline:
      version && (refused || unseen)
        ? { tone: refused ? 'warn' : 'update', meaning: version.title }
        : null,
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
  const update = notice?.kind === 'update' ? notice.version : null
  return { shown, version, update, primary, signedIn }
}
