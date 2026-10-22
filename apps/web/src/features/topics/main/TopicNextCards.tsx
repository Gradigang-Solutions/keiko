import { queryTerm, STRUGGLING_LAPSES } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useCardStatus } from '@/components/cards/useCardStatus'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { TableHead } from '@/components/table/TableHead'
import { questionOf } from '@/lib/content/questionOf'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'

const LISTED = 5

/** The topic's next cards by due date, then a link to the rest in Browse. */
export function TopicNextCards({ topic }: { topic: { path: string } }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const status = useCardStatus()
  const minute = useMinute()
  const query = queryTerm('tag', topic.path)
  const found = useQuery('card.search', { query, limit: LISTED, sort: { by: 'due' } }, [minute])
  if (!found) return null
  const more = found.total - found.cards.length
  return (
    <Section title={t('topic.cards')} count={found.total}>
      {found.cards.length === 0 ? (
        <EmptyNote align="start">{t('topic.noCards')}</EmptyNote>
      ) : (
        <DataTable>
          <TableHead>
            <tr>
              <th className="px-4 py-2.5 text-start font-medium">{t('browse.column.front')}</th>
              <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.status')}</th>
              <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.due')}</th>
              <th className="px-4 py-2.5 text-end font-medium">{t('browse.column.lapses')}</th>
            </tr>
          </TableHead>
          <tbody>
            {found.cards.map((card) => {
              const shown = status(card)
              return (
                <ListRow
                  as="tr"
                  key={card.id}
                  onClick={() => run('ui.cardEditor.open', { cardId: card.id })}
                >
                  <td dir="auto" className="max-w-0 truncate px-4 py-3 font-serif text-lead">
                    {questionOf(card)}
                  </td>
                  <td className={cn('px-3 py-3', shown.tone)}>{shown.text}</td>
                  <td className="px-3 py-3 text-ink-3">
                    {card.dueInDays === null || card.state === 'new'
                      ? '–'
                      : format.inDays(card.dueInDays)}
                  </td>
                  <NumberCell edge warn={card.lapses >= STRUGGLING_LAPSES} className="text-ink-3">
                    {format.number(card.lapses)}
                  </NumberCell>
                </ListRow>
              )
            })}
            <tr
              className="cursor-pointer text-brand-text hover:bg-pane"
              onClick={() => run('nav.browse.open', { query })}
            >
              <td colSpan={4} className="px-4 py-2.5 text-ui">
                <button type="button" className="hover:underline">
                  {more > 0 ? t('topic.moreInBrowse', { count: more }) : t('topic.openInBrowse')}
                </button>
              </td>
            </tr>
          </tbody>
        </DataTable>
      )}
    </Section>
  )
}
