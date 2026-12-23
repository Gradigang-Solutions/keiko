import { useStatsFilter } from '@/features/stats'
import { masteryTone } from '@/features/topics'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from '../panels/StatsPanel'
import { startingSort, topicSorts } from './columns'
import { RankedBars } from './RankedBars'

export function TopicBars() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { card } = useStatsCard()
  const { range, goal } = useStatsFilter()
  const sort = startingSort(topicSorts, card, { by: 'mastery', descending: false })
  const column = sort.by === 'topic' ? 'mastery' : sort.by
  const pages = usePages(
    'stats.byTopic.get',
    { range, sort: topicSorts[sort.by], descending: sort.descending, withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true, ...(card.rows ? { pageSize: card.rows } : {}) },
  )
  const rows = pages?.rows ?? []
  const most = Math.max(1, ...rows.map((row) => row.again))
  const figures = {
    mastery: ({ mastery }: (typeof rows)[number]) => ({
      share: mastery / 100,
      value: format.percent(mastery / 100),
      fill: masteryTone(mastery).bar,
    }),
    retention: ({ retention }: (typeof rows)[number]) => ({
      share: retention ?? 0,
      value: retention === null ? '–' : format.percent(retention, 1),
      warn: retention !== null && retention < goal,
    }),
    again: ({ again }: (typeof rows)[number]) => ({
      share: again / most,
      value: format.number(again),
    }),
  }
  return (
    <StatsPanel fit title={t('stats.byTopic')} detail={t(`stats.col.${column}`)}>
      {pages?.total === 0 ? (
        <EmptyNote>{t('stats.noTopics')}</EmptyNote>
      ) : (
        <RankedBars
          pages={pages}
          rows={rows.map((row) => ({
            key: row.topicId,
            name: row.path,
            onOpen: () => run('nav.topic.open', { topicId: row.topicId }),
            ...figures[column](row),
          }))}
        />
      )}
    </StatsPanel>
  )
}
