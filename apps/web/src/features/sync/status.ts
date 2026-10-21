import type { SyncProgress } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useT } from '@/lib/language'
import type { SyncView } from './controller'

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

export const stepLabels: Record<SyncProgress['step'], MessageKey> = {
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

export function statusLine(
  view: SyncView,
  since: string | null,
  t: ReturnType<typeof useT>,
  number: (value: number) => string = String,
): string {
  const count = ({ done, total }: { done: number; total?: number | null }) =>
    total ? ` · ${t('syncing.count', { done: number(done), total: number(total) })}` : ''
  switch (view.state) {
    case 'syncing':
      return view.progress
        ? `${t(stepLabels[view.progress.step])}${count(view.progress)}`
        : t('sync.syncing')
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
  if (view.media) return `${t('sync.downloadingMedia')}${count(view.media)}`
  if (view.pending > 0) return t('sync.waiting', { count: view.pending })
  return since ? t('sync.synced', { when: since }) : t('sync.notYet')
}
