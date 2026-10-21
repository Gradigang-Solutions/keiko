import type { SyncProgress } from '@keiko/data'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Progress } from '@keiko/ui-web/components/progress'
import { cn } from 'cn'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from '@keiko/ui-web/components/sonner'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { stepLabels, stepShare } from './status'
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

/** How long a sync runs before Y1 shows: a quick one doesn't flash it. */
const OVERLAY_DELAY = 300
/** Rows a download brings for Y1 to show on its own: a library coming down, not a few changes. */
const OVERLAY_ROWS = 1000

/**
 * Y1: a sync's steps and how far each is. It shows for a sync the user asked for (`watching`),
 * from the moment they did, whatever it waits on first (the device busy, the network), and they
 * can hide it; and on its own while a library comes down from the account (a new device, a
 * download), till it's here.
 */
function SyncingDialog({
  progress,
  watching,
  onHide,
}: {
  progress: SyncProgress | null
  watching: boolean
  onHide: () => void
}) {
  const t = useT()
  const format = useFormat()
  // A large download, and the cards prepared after it (only a large download has that step).
  const big =
    (progress?.step === 'download' && (progress.total ?? 0) >= OVERLAY_ROWS) ||
    progress?.step === 'prepare'
  const wanted = watching || big
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!wanted) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), OVERLAY_DELAY)
    return () => clearTimeout(timer)
  }, [wanted])
  // Its step and count once the sync says them; until then, that it's getting ready (the bar's
  // track pulsing: how far is unknown yet).
  const line = progress
    ? `${t(stepLabels[progress.step])}${
        progress.total
          ? ` · ${t('syncing.count', {
              done: format.number(progress.done),
              total: format.number(progress.total),
            })}`
          : ''
      }`
    : t('syncing.starting')
  const keep = (event: Event) => {
    if (!watching) event.preventDefault()
  }
  return (
    <Dialog open={wanted && shown} onOpenChange={(open) => !open && watching && onHide()}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={keep}
        onPointerDownOutside={keep}
        aria-describedby={undefined}
        className="max-w-sm"
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md bg-brand text-on-brand">
              <RefreshCw className="size-4 motion-safe:animate-spin" />
            </span>
            <DialogTitle>{t('syncing.title')}</DialogTitle>
          </div>
        </DialogHeader>
        <p role="status" className="text-[13px] text-ink-3">
          {line}
        </p>
        <Progress
          value={progress?.total ? stepShare(progress) * 100 : 0}
          className={cn(!progress?.total && 'motion-safe:animate-pulse')}
        />
        {watching && (
          <>
            <p className="text-[12.5px] text-ink-4">{t('syncing.keepUsing')}</p>
            <DialogFooter>
              <Button variant="outline" onClick={onHide}>
                {t('syncing.hide')}
              </Button>
            </DialogFooter>
          </>
        )}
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

/** A sync that worked says so briefly: every sync does, automatic ones too. */
const SYNCED_TOAST_MS = 1200

/** How a run ended, when it calls for saying so: synced, failed, offline, held back by a review. */
function useNoticeToast() {
  const t = useT()
  const sync = useSync()
  const { notice } = useSyncView(sync)
  useEffect(() => {
    if (!notice) return
    sync.dismissNotice()
    if (notice.kind === 'synced') toast.success(t('sync.done'), { duration: SYNCED_TOAST_MS })
    else if (notice.kind === 'offline') toast(t('sync.offlineNow'))
    else if (notice.kind === 'reviewing') toast(t('sync.afterReview'))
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
      duration: SYNCED_TOAST_MS,
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
}
