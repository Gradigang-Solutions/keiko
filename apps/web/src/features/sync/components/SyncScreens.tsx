import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { AnotherAccountDialog, useVersionMessage } from '@/features/account'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useSync } from '@/shared/hooks/sync/useSync'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import { versionNotice } from '@/shared/lib/sync/versionNotice'
import { AttachDialog } from './dialogs/AttachDialog'
import { ReplacedDialog } from './dialogs/ReplacedDialog'
import { SyncingDialog } from './dialogs/SyncingDialog'

export function SyncScreens({ covered, reviewing }: { covered: boolean; reviewing: boolean }) {
  const t = useT()
  const phone = usePhone()
  const sync = useSync()
  const view = useSyncView(sync)
  const { notice, synced } = view
  const messageOf = useVersionMessage()
  useEffect(() => {
    if (!synced) return
    sync.dismissSynced()
    if (phone) return
    toast.success(t('synced.title'), {
      description: t('synced.summary', { incoming: synced.incoming }),
      duration: SYNCED_TOAST_MS,
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
  useEffect(() => {
    if (!notice) return
    sync.dismissNotice()
    if (notice.full) toast.error(t('sync.storageFull'), { description: t('sync.storageFullBody') })
    else if (notice.kind === 'synced') {
      if (!phone) toast.success(t('sync.done'), { duration: SYNCED_TOAST_MS })
    } else if (notice.kind === 'offline') {
      if (!phone) toast(t(navigator.onLine ? 'sync.unreachable' : 'sync.offlineNow'))
    } else if (notice.kind === 'reviewing') toast(t('sync.afterReview'))
    else if (notice.kind === 'refused') {
      const refusal = versionNotice(view, null)
      if (!refusal) return
      const { title, body, action } = messageOf(refusal)
      toast.error(title, {
        description: body,
        ...(action && { action: { label: action.label, onClick: action.run } }),
      })
    } else toast.error(t('sync.failed'), notice.reason ? { description: notice.reason } : {})
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per notice
  }, [notice])
  const close = () => sync.show(null)
  return (
    <>
      {!covered && (
        <SyncingDialog
          progress={view.progress}
          watching={view.watching}
          reviewing={reviewing}
          onHide={() => sync.hideProgress()}
        />
      )}
      {view.dialog?.kind === 'replaced' && (
        <ReplacedDialog count={view.dialog.count} onClose={close} />
      )}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

const SYNCED_TOAST_MS = 1200
