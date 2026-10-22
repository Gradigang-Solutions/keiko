import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { DataTable } from '@/shared/ui/table/DataTable'
import { NumberCell } from '@/shared/ui/table/NumberCell'
import { sortHeaders } from '@/shared/ui/table/SortHeader'
import { TableHead } from '@/shared/ui/table/TableHead'
import { useSorting } from '@/shared/hooks/useSorting'
import { useStatsFilter } from '@/features/stats'
import { RetentionCell, TABLE_HEIGHT, topicSorts } from './columns'

export function TopicStatsTable() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { range, goal } = useStatsFilter()
  const { sort, toggle } = useSorting(
    { topic: false, retention: true, again: true, mastery: true },
    { by: 'mastery', descending: false },
  )
  const pages = usePages(
    'stats.byTopic.get',
    { range, sort: topicSorts[sort.by], descending: sort.descending, withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true },
  )
  const header = sortHeaders(sort, toggle)
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={t('stats.byTopic')}
        detail={
          <TextLink size="meta" onClick={() => run('nav.topics.open')}>
            {t('stats.allTopicsLink')}
          </TextLink>
        }
      />
      <DataTable
        framed={false}
        minWidth={380}
        maxHeight={TABLE_HEIGHT}
        footer={
          pages && (
            <>
              <ShowMore pages={pages} />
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
    </Panel>
  )
}
