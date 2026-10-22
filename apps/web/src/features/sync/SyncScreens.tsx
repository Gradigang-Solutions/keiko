import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { AnotherAccountDialog } from '@/features/account'
import { useT } from '@/lib/i18n/useT'
import { useSync } from '@/lib/sync/context'
import { useSyncView } from '@/lib/sync/view'
import { AttachDialog } from './dialogs/AttachDialog'
import { ReplacedDialog } from './dialogs/ReplacedDialog'
import { SyncingDialog } from './dialogs/SyncingDialog'

/** The syncing overlay, the dialog the controller asks for, and the sync toasts. */
export function SyncScreens() {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const { notice, synced } = view
  useEffect(() => {
    if (!synced) return
    sync.dismissSynced()
    toast.success(t('synced.title'), {
      description: t('synced.summary', { incoming: synced.incoming }),
      duration: SYNCED_TOAST_MS,
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
  useEffect(() => {
    if (!notice) return
    sync.dismissNotice()
    if (notice.kind === 'synced') toast.success(t('sync.done'), { duration: SYNCED_TOAST_MS })
    else if (notice.kind === 'offline') toast(t('sync.offlineNow'))
    else if (notice.kind === 'reviewing') toast(t('sync.afterReview'))
    else toast.error(t('sync.failed'), notice.reason ? { description: notice.reason } : {})
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per notice
  }, [notice])
  const close = () => sync.show(null)
  return (
    <>
      <SyncingDialog
        progress={view.progress}
        watching={view.watching}
        onHide={() => sync.hideProgress()}
      />
      {view.dialog?.kind === 'replaced' && (
        <ReplacedDialog count={view.dialog.count} onClose={close} />
      )}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

const SYNCED_TOAST_MS = 1200
