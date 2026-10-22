import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, RefreshCw, TriangleAlert } from 'lucide-react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSync } from '@/shared/hooks/sync/useSync'
import { statusLine } from '@/shared/lib/sync/status'
import { useSince } from '@/shared/hooks/sync/useSince'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'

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
