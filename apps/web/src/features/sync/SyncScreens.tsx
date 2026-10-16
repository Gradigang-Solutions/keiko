import type { SyncProgress } from '@keiko/data'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Progress } from '@keiko/ui-web/components/progress'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { stepShare } from './status'
import { useSync } from '@/lib/syncContext'
import { useSyncView } from './controller'
import { AnotherAccountDialog, AttachDialog } from './Accounts'
import { useDrastic } from './Drastic'

/** Every sync screen (14), shown as the sync's state calls for it. */
export function SyncScreens() {
  const sync = useSync()
  const view = useSyncView(sync)
  useSyncedToast()
  useNoticeToast()
  useBackedUpToast()
  const close = () => sync.show(null)
  return (
    <>
      <DownloadingOverlay progress={view.progress} />
      {view.dialog?.kind === 'replaced' && (
        <ReplacedDialog count={view.dialog.count} onClose={close} />
      )}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

/** How long a download runs before Y1 shows: a quick one doesn't flash it. */
const OVERLAY_DELAY = 300
/** Rows a download brings for Y1 to show: a library coming down, not a few changes. */
const OVERLAY_ROWS = 1000

/**
 * Y1: while a library comes down from the account (a new device, a download), with how far it
 * is. Not dismissable: it's over once the library is here.
 */
function DownloadingOverlay({ progress }: { progress: SyncProgress | null }) {
  const t = useT()
  const format = useFormat()
  const big = progress?.step === 'download' && (progress.total ?? 0) >= OVERLAY_ROWS
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!big) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), OVERLAY_DELAY)
    return () => clearTimeout(timer)
  }, [big])
  return (
    <Dialog open={big && shown}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-sm"
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md bg-brand text-white">
              <RefreshCw className="size-4" />
            </span>
            <DialogTitle>{t('syncing.title')}</DialogTitle>
          </div>
        </DialogHeader>
        {progress?.total ? (
          <p className="text-[13px] text-ink-3">
            {t('syncing.download')} ·{' '}
            {t('syncing.count', {
              done: format.number(progress.done),
              total: format.number(progress.total),
            })}
          </p>
        ) : null}
        <Progress value={progress ? stepShare(progress) * 100 : 0} />
        <DialogDescription>{t('syncing.note')}</DialogDescription>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The account's library was replaced (an upload from another device, a restore) while this
 * device has changes of its own: they wait until the user picks Download (the account's library,
 * these changes dropped) or Upload (this device's library becomes the account's).
 */
function ReplacedDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const drastic = useDrastic(onClose)
  const option = (
    word: 'discard' | 'overwrite',
    title: Parameters<typeof t>[0],
    hint: Parameters<typeof t>[0],
  ) => (
    <button
      type="button"
      onClick={() => drastic.ask(word)}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span className="text-[14px] font-semibold">{t(title)}</span>
      <span className="text-[13px] text-ink-3">{t(hint)}</span>
    </button>
  )
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t('replaced.title')}</DialogTitle>
          <DialogDescription>{t('replaced.body', { count })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {option('discard', 'replaced.download', 'replaced.downloadHint')}
          {option('overwrite', 'replaced.upload', 'replaced.uploadHint')}
        </div>
        {drastic.dialog}
      </DialogContent>
    </Dialog>
  )
}

/** "Backed up" once a backup is made, wherever it started (Settings, the palette). */
function useBackedUpToast() {
  const t = useT()
  const { bus } = useDevice()
  useEffect(
    () =>
      bus.onRun((record) => {
        if (record.commandId === 'backup.create' && record.status === 'ok') {
          toast.success(t('settings.backedUp'))
        }
      }),
    [bus, t],
  )
}

/** How a run ended, when it calls for saying so: synced (asked for), failed, offline. */
function useNoticeToast() {
  const t = useT()
  const sync = useSync()
  const { notice } = useSyncView(sync)
  useEffect(() => {
    if (!notice) return
    sync.dismissNotice()
    if (notice.kind === 'synced') toast.success(t('sync.done'))
    else if (notice.kind === 'offline') toast(t('sync.offlineNow'))
    else toast.error(t('sync.failed'), notice.reason ? { description: notice.reason } : {})
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per notice
  }, [notice])
}

/** Y2a: after a sync that brought changes. */
function useSyncedToast() {
  const t = useT()
  const sync = useSync()
  const { synced } = useSyncView(sync)
  useEffect(() => {
    if (!synced) return
    sync.dismissSynced()
    toast.success(t('synced.title'), {
      description: t('synced.summary', { incoming: synced.incoming }),
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
}
