import type { TopicOrder } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { MasteryBar } from '@/components/topics/MasteryBar'
import { TopicDot } from '@/components/topics/TopicDot'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { SortHeader } from '@/components/table/SortHeader'
import { TableHead } from '@/components/table/TableHead'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useView } from '@/lib/screen/views'
import type { ListedTopic } from '../list/useTopicList'
import { firstSort, sortTopics, valuesDescend } from './topicMeta'

/** The topics as a table; a column header sorts by it, again to reverse. */
export function TopicTable({ topics }: { topics: readonly ListedTopic[] }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const sort = useView('topics.sort')
  const shown = { by: sort.by, descending: valuesDescend(sort) }
  const onSort = (by: TopicOrder) =>
    sortTopics(sort.by === by ? { by, descending: !sort.descending } : firstSort(by))
  const header = (label: string, by: TopicOrder, end = false) => (
    <SortHeader
      label={label}
      by={by}
      sort={shown}
      onSort={onSort}
      className={cn('px-3', end ? 'text-end' : 'text-start')}
    />
  )
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  return (
    <DataTable
      minWidth={640}
      footer={topics.length === 0 && <EmptyNote space="roomy">{t('topics.noMatch')}</EmptyNote>}
    >
      <TableHead>
        <tr>
          {header(t('topics.col.path'), 'name')}
          <th scope="col" className="px-3 py-2 text-start font-medium">
            {t('topics.col.title')}
          </th>
          {header(t('topics.col.cards'), 'cards', true)}
          {header(t('topic.dueToday'), 'due', true)}
          {header(t('topics.col.material'), 'materials', true)}
          {header(t('topics.col.mastery'), 'mastery')}
        </tr>
      </TableHead>
      <tbody>
        {topics.map((topic) => (
          <ListRow as="tr" key={topic.id} onClick={() => open(topic.id)}>
            <td className="px-3 py-2.5">
              <span className="flex items-center gap-2">
                <TopicDot path={topic.path} />
                <button
                  type="button"
                  dir="auto"
                  className="truncate font-mono text-ui"
                  onClick={(event) => {
                    event.stopPropagation()
                    open(topic.id)
                  }}
                >
                  {topic.path}
                </button>
              </span>
            </td>
            <td dir="auto" className="px-3 py-2.5 font-serif text-lead">
              {topic.title ?? ''}
            </td>
            <NumberCell>{format.number(topic.cards)}</NumberCell>
            <NumberCell>{topic.due > 0 ? format.number(topic.due) : '–'}</NumberCell>
            <NumberCell>{topic.materials > 0 ? format.number(topic.materials) : '–'}</NumberCell>
            <td className="w-[160px] px-3 py-2.5">
              <MasteryBar mastery={topic.mastery} />
            </td>
          </ListRow>
        ))}
      </tbody>
    </DataTable>
  )
}
