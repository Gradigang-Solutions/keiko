import type { SyncProgress, SyncStep } from '@keiko/data'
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

/** What each of a sync's steps is called (Y1, and the status line while one runs). */
export const stepLabels: Record<SyncStep, MessageKey> = {
  download: 'syncing.download',
  apply: 'syncing.apply',
  reapply: 'syncing.reapply',
  save: 'syncing.save',
  upload: 'syncing.upload',
}

/** How far a sync is through its steps, 0 to 1: the steps done, and the share of the current. */
export function stepsShare(progress: SyncProgress): number {
  const step = Math.max(0, progress.steps.indexOf(progress.step))
  const within = progress.total ? Math.min(1, progress.done / progress.total) : 0
  return (step + within) / progress.steps.length
}

/**
 * How far the work under way is, 0 to 1 (the status line's bar): a sync's step and count, then
 * the media coming down; null when nothing countable runs.
 */
export function syncShare(view: SyncView): number | null {
  if (view.state === 'syncing' && view.progress) return stepsShare(view.progress)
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
