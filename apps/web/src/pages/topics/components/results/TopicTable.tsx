import type { TopicOrder } from '@keiko/commands'
import { MasteryBar } from '@/shared/ui/topics/MasteryBar'
import { TopicDot } from '@/shared/ui/topics/TopicDot'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { DataTable } from '@/shared/ui/table/DataTable'
import { NumberCell } from '@/shared/ui/table/NumberCell'
import { sortHeaders } from '@/shared/ui/table/SortHeader'
import { TableHead } from '@/shared/ui/table/TableHead'
import { useRun } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useView } from '@/shared/lib/screen/views'
import type { ListedTopic } from '../../hooks/useTopicList'
import { firstSort, sortTopics, valuesDescend } from '../../lib/topicMeta'

export function TopicTable({ topics }: { topics: readonly ListedTopic[] }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const sort = useView('topics.sort')
  const shown = { by: sort.by, descending: valuesDescend(sort) }
  const onSort = (by: TopicOrder) =>
    sortTopics(sort.by === by ? { by, descending: !sort.descending } : firstSort(by))
  const header = sortHeaders(shown, onSort)
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  return (
    <DataTable
      minWidth={640}
      footer={topics.length === 0 && <EmptyNote space="roomy">{t('topics.noMatch')}</EmptyNote>}
    >
      <TableHead>
        <tr>
          {header('name', t('topics.col.path'), 'px-3 text-start')}
          <th scope="col" className="px-3 py-2 text-start font-medium">
            {t('topics.col.title')}
          </th>
          {header('cards', t('topics.col.cards'), 'px-3 text-end')}
          {header('due', t('topic.dueToday'), 'px-3 text-end')}
          {header('materials', t('topics.col.material'), 'px-3 text-end')}
          {header('mastery', t('topics.col.mastery'), 'px-3 text-start')}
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
