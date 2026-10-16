import type { IncomingSummary, SyncProgress } from '@keiko/data'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Progress } from '@keiko/ui-web/components/progress'
import { Check, Loader2, RefreshCw } from 'lucide-react'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { stepLabels, stepsShare } from './status'
import { useSync } from '@/lib/syncContext'
import { useSyncView } from './controller'
import { ChangesDialog, IncomingDialog } from './Changes'
import { ConflictsDialog } from './Conflicts'
import { AnotherAccountDialog, AttachDialog } from './Accounts'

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
      <SyncingOverlay progress={view.progress} />
      {view.dialog?.kind === 'changes' && <ChangesDialog onClose={close} />}
      {view.dialog?.kind === 'awaitingReview' && <IncomingDialog onClose={close} />}
      {view.dialog?.kind === 'conflicts' && <ConflictsDialog onClose={close} />}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

/** How long a sync bringing changes runs before Y1 shows: a quick one doesn't flash it. */
const OVERLAY_DELAY = 300

/**
 * Y1: while a sync brings changes in, from their download to saving them (and uploading this
 * device's), so nothing is started on a library about to change. Not dismissable. The steps this
 * sync goes through, each done, in progress or to come, with its count when the engine reports it.
 */
function SyncingOverlay({ progress }: { progress: SyncProgress | null }) {
  const t = useT()
  const format = useFormat()
  const incoming = progress?.steps.includes('apply') === true
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!incoming) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), OVERLAY_DELAY)
    return () => clearTimeout(timer)
  }, [incoming])
  const steps = progress?.steps ?? []
  const current = progress ? steps.indexOf(progress.step) : -1
  return (
    <Dialog open={incoming && shown}>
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
        <ul className="flex flex-col gap-2 text-[13px]">
          {steps.map((step, i) => (
            <li key={step} className={cn('flex items-center gap-2', i > current && 'text-ink-4')}>
              {i < current ? (
                <Check className="size-4 text-green" />
              ) : i === current ? (
                <Loader2 className="size-4 animate-spin text-ink-4" />
              ) : (
                <span className="size-4" />
              )}
              <span className="flex-1">{t(stepLabels[step])}</span>
              {i === current && progress?.total ? (
                <span className="font-mono text-[12px] text-ink-4">
                  {t('syncing.count', {
                    done: format.number(progress.done),
                    total: format.number(progress.total),
                  })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        <Progress value={progress ? stepsShare(progress) * 100 : 0} />
        <DialogDescription>{t('syncing.note')}</DialogDescription>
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
  const { bus } = useDevice()
  const { synced } = useSyncView(sync)
  const intl = useIntl()
  const { deviceId: thisDevice } = useDevice()
  useEffect(() => {
    if (!synced) return
    sync.dismissSynced()
    const named = async () => {
      const summary = (await bus.query('sync.incoming.get', {})) as IncomingSummary | null
      // The account's devices, listed now: a signed-in device that just synced.
      const devices = await bus.query('device.list').catch(() => [])
      const name = (deviceId: string) =>
        deviceId === thisDevice
          ? t('changes.thisDevice')
          : (devices.find((d) => d.deviceId === deviceId)?.name ?? t('changes.anotherDevice'))
      const sources = summary
        ? [...new Set(summary.sources.map((s) => name(s.source.deviceId)))]
        : [t('changes.anotherDevice')]
      return intl.formatList(sources, { type: 'conjunction' })
    }
    named()
      .then((sources) => {
        toast.success(t('synced.title'), {
          description: t('synced.summary', {
            incoming: synced.incoming,
            reapplied: synced.reapplied,
            sources,
          }),
          action: {
            label: t('synced.view'),
            onClick: () => void bus.execute('ui.syncSummary.open'),
          },
        })
      })
      .catch(() => {})
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
}
