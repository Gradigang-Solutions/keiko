import { statsRanges, type StatsRange } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { Download } from 'lucide-react'
import { useAskAi } from '@/lib/ai/useAskAi'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { saveFile } from '@/lib/files/saveFile'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useQuery } from '@/lib/read/useQuery'
import { flatDecks } from '@/lib/content/flatDecks'
import { saveView } from '@/lib/screen/views'
import { AskAiButton } from '@/components/buttons/AskAiButton'
import { IconButton } from '@/components/buttons/IconButton'
import { PageHeader } from '@/components/page/PageHeader'
import { ScopeSelects } from './ScopeSelects'
import { useStatsFilter, type StatsScope } from './useStatsFilter'

export function StatsHeader() {
  const t = useT()
  const phone = usePhone()
  const { bus, exports } = useDevice()
  const askAi = useAskAi()
  const { range, scope } = useStatsFilter()
  const what = useScopeName(scope)
  const rangeLabels: Record<StatsRange, string> = {
    '1m': t('stats.range.1m'),
    '3m': t('stats.range.3m'),
    ytd: t('stats.range.ytd'),
    '1y': t('stats.range.1y'),
    all: t('stats.range.all'),
  }
  const params = {
    range,
    scope: {
      ...(scope.deckId ? { deckId: scope.deckId } : {}),
      ...(scope.topicId ? { topicId: scope.topicId } : {}),
    },
  }
  const exportLog = async () => {
    try {
      await saveFile(exports, await bus.execute('stats.export', params))
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <PageHeader
      title={t('screen.stats')}
      lead={<span dir="auto">{t('stats.subtitle', { range: rangeLabels[range], what })}</span>}
      actions={
        <>
          <ScopeSelects />
          <RangeControl range={range} />
          {askAi && (
            <AskAiButton
              className="max-sm:w-full"
              onClick={() => askAi.explainStats(range, params.scope)}
            >
              {t('stats.explain')}
            </AskAiButton>
          )}
          {!phone && (
            <IconButton label={t('stats.exportLog')} tone="normal" onClick={() => void exportLog()}>
              <Download />
            </IconButton>
          )}
        </>
      }
    />
  )
}

function RangeControl({ range }: { range: StatsRange }) {
  const t = useT()
  return (
    <div
      role="radiogroup"
      aria-label={t('stats.rangeLabel')}
      className="flex rounded-lg bg-pane p-0.5 max-sm:w-full"
    >
      {statsRanges.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={range === r}
          className={cn(
            'h-7 rounded-md px-3 text-ui font-medium text-ink-3 max-sm:flex-1',
            range === r && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('stats.range', r)}
        >
          {t(`stats.short.${r}`)}
        </button>
      ))}
    </div>
  )
}

function useScopeName(scope: StatsScope): string {
  const t = useT()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const deck = decks && scope.deckId ? flatDecks(decks).find((d) => d.id === scope.deckId) : null
  const topic = topics && scope.topicId ? topics.find((x) => x.id === scope.topicId) : null
  return deck ? deck.path : topic ? topic.path : t('stats.everything')
}
