import type { TopicOrder } from '@keiko/commands'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'
import { LayoutGrid, List, X } from 'lucide-react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { firstSort, menuOrders, sortTopics } from '../../lib/topicMeta'
import { TopicFilterTabs } from './TopicFilterTabs'

export function TopicsToolbar({ deckId }: { deckId?: string | undefined }) {
  const view = useView('topics.view')
  return (
    <div className="flex flex-wrap items-center gap-3">
      <TopicFilterTabs deckId={deckId} />
      {deckId && <DeckChip deckId={deckId} />}
      <div className="ms-auto flex items-center gap-2">
        {view === 'grid' && <SortMenu />}
        <ViewToggle view={view} />
      </div>
    </div>
  )
}

function DeckChip({ deckId }: { deckId: string }) {
  const t = useT()
  const run = useRun()
  const deck = useQuery('deck.get', { deckId })
  if (!deck) return null
  return (
    <span className="flex items-center gap-1.5 rounded-full border border-line bg-surface ps-3 pe-1.5 py-1 text-ui">
      {t('topics.inDeck', { deck: deck.name })}
      <button
        type="button"
        aria-label={t('topics.allDecks')}
        className="rounded-full p-0.5 text-ink-4 hover:bg-pane hover:text-ink-1"
        onClick={() => run('nav.topics.open')}
      >
        <X className="size-3.5" />
      </button>
    </span>
  )
}

function SortMenu() {
  const t = useT()
  const sort = useView('topics.sort')
  const orders = menuOrders.includes(sort.by) ? menuOrders : [...menuOrders, sort.by]
  return (
    <Select value={sort.by} onValueChange={(by) => sortTopics(firstSort(by as TopicOrder))}>
      <SelectTrigger size="sm" className="gap-1.5" aria-label={t('topics.sortLabel')}>
        <span className="text-ink-4">{t('topics.sortLabel')}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {orders.map((by) => (
          <SelectItem key={by} value={by}>
            {t(`topics.sort.${by}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ViewToggle({ view }: { view: 'grid' | 'list' }) {
  const t = useT()
  return (
    <div className="flex rounded-lg bg-pane p-0.5">
      {(
        [
          ['grid', LayoutGrid, t('topics.grid')],
          ['list', List, t('topics.list')],
        ] as const
      ).map(([value, Icon, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={view === value}
          className={cn(
            'flex size-7 items-center justify-center rounded-md text-ink-4',
            view === value && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('topics.view', value)}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  )
}
