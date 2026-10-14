import type { IncomingSummary, SyncProgress } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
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
import { useEffect } from 'react'
import { useIntl } from 'react-intl'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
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
      <SyncingOverlay
        open={view.state === 'syncing' && view.phase === 'rebasing'}
        progress={view.progress}
      />
      {view.dialog?.kind === 'changes' && <ChangesDialog onClose={close} />}
      {view.dialog?.kind === 'awaitingReview' && <IncomingDialog onClose={close} />}
      {view.dialog?.kind === 'conflicts' && <ConflictsDialog onClose={close} />}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

const syncSteps = ['download', 'apply', 'reapply', 'upload'] as const
const stepLabels: Record<(typeof syncSteps)[number], MessageKey> = {
  download: 'syncing.download',
  apply: 'syncing.apply',
  reapply: 'syncing.reapply',
  upload: 'syncing.upload',
}

/**
 * Y1: while a rebase blocks editing. Not dismissable. Each step done, in progress or to come,
 * with its count (how many changes, how far through them) when the engine reports it.
 */
function SyncingOverlay({ open, progress }: { open: boolean; progress: SyncProgress | null }) {
  const t = useT()
  const format = useFormat()
  const current = syncSteps.indexOf(progress?.step ?? 'download')
  const share = progress?.total ? Math.min(1, progress.done / progress.total) : 0
  return (
    <Dialog open={open}>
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
          {syncSteps.map((step, i) => (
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
        <Progress value={((current + share) / syncSteps.length) * 100} />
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
