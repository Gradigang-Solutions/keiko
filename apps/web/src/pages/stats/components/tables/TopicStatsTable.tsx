import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { DataTable } from '@/shared/ui/table/DataTable'
import { NumberCell } from '@/shared/ui/table/NumberCell'
import { sortHeaders } from '@/shared/ui/table/SortHeader'
import { TableHead } from '@/shared/ui/table/TableHead'
import { useSorting } from '@/shared/hooks/useSorting'
import { useStatsFilter } from '@/features/stats'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from '../panels/StatsPanel'
import { topicSorts, startingSort } from './columns'
import { RetentionCell } from './RetentionCell'

export function TopicStatsTable() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { card } = useStatsCard()
  const { range, goal } = useStatsFilter()
  const { sort, toggle } = useSorting(
    { topic: false, retention: true, again: true, mastery: true },
    startingSort(topicSorts, card, { by: 'mastery', descending: false }),
  )
  const pages = usePages(
    'stats.byTopic.get',
    { range, sort: topicSorts[sort.by], descending: sort.descending, withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true, ...(card.rows ? { pageSize: card.rows } : {}) },
  )
  const header = sortHeaders(sort, toggle)
  return (
    <StatsPanel
      fit
      title={t('stats.byTopic')}
      detail={
        <TextLink size="meta" onClick={() => run('nav.topics.open')}>
          {t('stats.allTopicsLink')}
        </TextLink>
      }
    >
      <DataTable
        framed={false}
        minWidth={380}
        className="flex min-h-0 flex-col"
        footer={
          pages && (
            <>
              {!card.rows && <ShowMore pages={pages} />}
              {pages.total === 0 && <EmptyNote>{t('stats.noTopics')}</EmptyNote>}
            </>
          )
        }
      >
        <TableHead>
          <tr>
            {header('topic', t('stats.col.topic'), 'px-5 text-start')}
            {header('retention', t('stats.col.retention'), 'px-3 text-end')}
            {header('again', t('stats.col.again'), 'px-3 text-end')}
            {header('mastery', t('stats.col.mastery'), 'px-5 text-end')}
          </tr>
        </TableHead>
        <tbody>
          {(pages?.rows ?? []).map((row) => (
            <ListRow
              as="tr"
              key={row.topicId}
              onClick={() => run('nav.topic.open', { topicId: row.topicId })}
            >
              <td dir="auto" className="px-5 py-2.5 font-mono text-ui">
                {row.path}
              </td>
              <RetentionCell retention={row.retention} goal={goal} />
              <NumberCell>{format.number(row.again)}</NumberCell>
              <NumberCell edge>{format.percent(row.mastery / 100)}</NumberCell>
            </ListRow>
          ))}
        </tbody>
      </DataTable>
    </StatsPanel>
  )
}
