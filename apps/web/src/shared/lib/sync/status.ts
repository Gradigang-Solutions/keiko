import type { SyncProgress } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
import type { useT } from '@/shared/hooks/i18n/useT'
import type { SyncView } from './view'

const stepLabels: Record<SyncProgress['step'], MessageKey> = {
  download: 'syncing.download',
  prepare: 'syncing.prepare',
  media: 'syncing.media',
  upload: 'syncing.upload',
}

export function stepShare(progress: SyncProgress): number {
  return progress.total ? Math.min(1, progress.done / progress.total) : 0
}

function activity(view: SyncView) {
  const { state, phase, progress, media } = view
  if (state === 'syncing' && progress) return { ...progress, label: stepLabels[progress.step] }
  if (media && (state === 'syncing' || (state === 'idle' && phase !== 'replaced')))
    return { ...media, label: 'sync.downloadingMedia' as const }
  return null
}

export function syncShare(view: SyncView): number | null {
  const current = activity(view)
  return current?.total ? Math.min(1, current.done / current.total) : null
}

type T = ReturnType<typeof useT>

const countOf = (
  { done, total }: { done: number; total?: number | null },
  t: T,
  number: (value: number) => string,
) => (total ? ` · ${t('syncing.count', { done: number(done), total: number(total) })}` : '')

export const progressLine = (
  progress: SyncProgress,
  t: T,
  number: (value: number) => string = String,
): string => `${t(stepLabels[progress.step])}${countOf(progress, t, number)}`

export function statusLine(
  view: SyncView,
  since: string | null,
  t: T,
  number: (value: number) => string = String,
): string {
  const current = activity(view)
  return `${statusLabel(view, since, t)}${current ? countOf(current, t, number) : ''}`
}

export function statusLabel(view: SyncView, since: string | null, t: T): string {
  const current = activity(view)
  if (current) return t(current.label)
  switch (view.state) {
    case 'syncing':
      return t('sync.syncing')
    case 'offline':
      return t('sync.offline')
    case 'blocked':
      return t('sync.appBehind')
    case 'failed':
      if (view.outdated) return t('sync.appBehind')
      return t(view.behind ? 'sync.serverBehind' : 'sync.failed')
    case 'signedOut':
      return t(view.expired ? 'sync.signInAgain' : 'sync.signedOut')
  }
  if (view.phase === 'replaced') return t('sync.replaced')
  if (view.full) return t('sync.storageFull')
  if (view.pending > 0) return t('sync.waiting', { count: view.pending })
  return since ? t('sync.synced', { when: since }) : t('sync.notYet')
}
