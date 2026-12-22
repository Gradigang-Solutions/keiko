import { useStatsFilter } from '@/features/stats'
import { TopicRow } from '@/features/topics'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from '../panels/StatsPanel'

export function WeakestTopics() {
  const t = useT()
  const run = useRun()
  const { card } = useStatsCard()
  const { range } = useStatsFilter()
  const pages = usePages(
    'stats.byTopic.get',
    { range, sort: 'weakest', withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true, ...(card.rows ? { pageSize: card.rows } : {}) },
  )
  return (
    <StatsPanel fit title={t('stats.weakestTopics')} detail={t('stats.col.mastery')}>
      {pages?.total === 0 ? (
        <EmptyNote>{t('stats.noTopics')}</EmptyNote>
      ) : (
        <div className="-mx-5 min-h-0 overflow-y-auto">
          <ul>
            {(pages?.rows ?? []).map((row) => (
              <TopicRow
                key={row.topicId}
                name={row.path}
                mastery={row.mastery}
                chevron={false}
                className="*:px-5"
                onOpen={() => run('nav.topic.open', { topicId: row.topicId })}
              />
            ))}
          </ul>
          {pages && !card.rows && <ShowMore pages={pages} />}
        </div>
      )}
    </StatsPanel>
  )
}
