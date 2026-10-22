import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, RefreshCw, TriangleAlert } from 'lucide-react'
import { IconTile } from '@/components/controls/IconTile'
import { ItemRow } from '@/components/rows/ItemRow'
import { useFormat } from '@/lib/i18n/useFormat'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useSync } from '@/lib/sync/context'
import { statusLine, useSince } from '@/lib/sync/status'
import { useSyncView } from '@/lib/sync/view'

/** The last sync, what the library holds, and Sync now. */
export function SyncStatusRow() {
  const t = useT()
  const format = useFormat()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const cards = useQuery('card.count', { query: '' })
  const topics = useQuery('topic.paths.list', undefined)
  const ok = view.state === 'idle' && view.phase === 'idle' && view.pending === 0
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'replaced'
  return (
    <ItemRow
      icon={
        <IconTile
          shape="round"
          tone={warn ? 'warn' : ok ? 'ok' : 'muted'}
          icon={warn ? <TriangleAlert /> : <Check />}
        />
      }
      title={statusLine(view, since, t, format.number)}
      meta={
        <>
          {metaLine([
            t('home.cards', { count: cards ?? 0 }),
            t('topics.countTopics', { count: topics?.length ?? 0 }),
          ])}
          {view.reason && <span className="block text-meta text-ink-4">{view.reason}</span>}
        </>
      }
      end={
        <Button
          variant="outline"
          size="sm"
          disabled={view.state === 'syncing'}
          onClick={() => void sync.syncNow({ asked: true })}
        >
          <RefreshCw className={cn(view.state === 'syncing' && 'animate-spin')} />
          {t('sync.now')}
        </Button>
      }
    />
  )
}
