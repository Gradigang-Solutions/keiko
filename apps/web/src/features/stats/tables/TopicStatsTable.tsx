import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { usePages } from '@/lib/read/usePages'
import { ShowMore } from '@/components/buttons/ShowMore'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { SortHeader } from '@/components/table/SortHeader'
import { TableHead } from '@/components/table/TableHead'
import { useSorting } from '@/components/table/useSorting'
import { useStatsFilter } from '../filter/useStatsFilter'
import { RetentionCell, TABLE_HEIGHT, topicSorts } from './columns'

/** Each topic's retention, again count and mastery over the range. */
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
  const header = (by: typeof sort.by, label: string, className: string) => (
    <SortHeader label={label} by={by} sort={sort} onSort={toggle} className={className} />
  )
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
