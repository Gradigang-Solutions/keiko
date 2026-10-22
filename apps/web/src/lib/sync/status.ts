import type { SyncProgress } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useT } from '@/lib/i18n/useT'
import type { SyncView } from './view'

export function useSince(at: number | null): string | null {
  const t = useT()
  const intl = useIntl()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  if (at === null) return null
  const seconds = Math.round((at - now) / 1000)
  if (seconds > -60) return t('sync.justNow')
  const minutes = Math.round(seconds / 60)
  if (minutes > -60) return intl.formatRelativeTime(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours > -24) return intl.formatRelativeTime(hours, 'hour')
  return intl.formatRelativeTime(Math.round(hours / 24), 'day')
}

const stepLabels: Record<SyncProgress['step'], MessageKey> = {
  download: 'syncing.download',
  prepare: 'syncing.prepare',
  media: 'syncing.media',
  upload: 'syncing.upload',
}

export function stepShare(progress: SyncProgress): number {
  return progress.total ? Math.min(1, progress.done / progress.total) : 0
}

export function syncShare(view: SyncView): number | null {
  if (view.state === 'syncing' && view.progress) return stepShare(view.progress)
  if (view.media) return view.media.done / view.media.total
  return null
}

type T = ReturnType<typeof useT>

const countOf = (
  { done, total }: { done: number; total?: number | null },
  t: T,
  number: (value: number) => string,
) => (total ? ` · ${t('syncing.count', { done: number(done), total: number(total) })}` : '')

/** The step a sync is at, with how far it is when that's known. */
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
  switch (view.state) {
    case 'syncing':
      return view.progress ? progressLine(view.progress, t, number) : t('sync.syncing')
    case 'offline':
      return t('sync.offline')
    case 'blocked':
      return t('sync.blocked')
    case 'failed':
      return t('sync.failed')
    case 'signedOut':
      return t(view.expired ? 'sync.signInAgain' : 'sync.signedOut')
  }
  if (view.phase === 'replaced') return t('sync.replaced')
  if (view.media) return `${t('sync.downloadingMedia')}${countOf(view.media, t, number)}`
  if (view.pending > 0) return t('sync.waiting', { count: view.pending })
  return since ? t('sync.synced', { when: since }) : t('sync.notYet')
}
