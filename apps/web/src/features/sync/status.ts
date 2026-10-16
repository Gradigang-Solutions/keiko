import type { MessageKey } from '@keiko/i18n'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { useT } from '@/lib/language'
import type { SyncView } from './controller'

/** "Synced · 3 minutes ago", following the clock. */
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

/** A sync's steps, in order (Y1, and the status line while one runs). */
export const syncSteps = ['download', 'apply', 'reapply', 'upload'] as const
export const stepLabels: Record<(typeof syncSteps)[number], MessageKey> = {
  download: 'syncing.download',
  apply: 'syncing.apply',
  reapply: 'syncing.reapply',
  upload: 'syncing.upload',
}

/**
 * How far the work under way is, 0 to 1 (the status line's bar): a sync's step and count, then
 * the media coming down; null when nothing countable runs.
 */
export function syncShare(view: SyncView): number | null {
  if (view.state === 'syncing' && view.progress) {
    const step = syncSteps.indexOf(view.progress.step)
    const within = view.progress.total ? Math.min(1, view.progress.done / view.progress.total) : 0
    return (Math.max(0, step) + within) / syncSteps.length
  }
  if (view.media) return view.media.done / view.media.total
  return null
}

/**
 * The status line under the account's name: while a sync runs, its step and how far ("Downloading
 * changes · 1,200 of 8,000"), then the media coming down; otherwise how sync stands.
 */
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
  if (view.phase === 'conflicts') return t('sync.conflicts')
  if (view.phase === 'awaitingReview') return t('sync.toReview')
  if (view.media) return `${t('sync.downloadingMedia')}${count(view.media)}`
  if (view.pending > 0) return t('sync.waiting', { count: view.pending })
  return since ? t('sync.synced', { when: since }) : t('sync.notYet')
}
