import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { usePages } from '@/lib/read/usePages'
import { ShowMore } from '@/components/buttons/ShowMore'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { SortHeader } from '@/components/table/SortHeader'
import { TableHead } from '@/components/table/TableHead'
import { useSorting } from '@/components/table/useSorting'
import { useStatsFilter } from '../filter/useStatsFilter'
import { deckSorts, RetentionCell, TABLE_HEIGHT } from './columns'

/** Each deck's reviews, retention, time and mature share over the range. */
export function DeckStatsTable() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { range, goal } = useStatsFilter()
  const { sort, toggle } = useSorting(
    { deck: false, reviews: true, retention: true, time: true, mature: true },
    { by: 'reviews', descending: true },
  )
  const pages = usePages(
    'stats.byDeck.get',
    { range, sort: deckSorts[sort.by], descending: sort.descending },
    (page) => page.decks,
    { refresh: [useMinute()], keep: true },
  )
  const header = (by: typeof sort.by, label: string, className: string) => (
    <SortHeader label={label} by={by} sort={sort} onSort={toggle} className={className} />
  )
  return (
    <Panel as="section" pad="normal">
      <PanelTitle title={t('stats.byDeck')} />
      <DataTable
        framed={false}
        minWidth={460}
        maxHeight={TABLE_HEIGHT}
        footer={pages && <ShowMore pages={pages} />}
      >
        <TableHead>
          <tr>
            {header('deck', t('stats.col.deck'), 'px-5 text-start')}
            {header('reviews', t('stats.col.reviews'), 'px-3 text-end')}
            {header('retention', t('stats.col.retention'), 'px-3 text-end')}
            {header('time', t('stats.col.time'), 'px-3 text-end')}
            {header('mature', t('stats.col.mature'), 'px-5 text-end')}
          </tr>
        </TableHead>
        <tbody>
          {(pages?.rows ?? []).map((row) => (
            <ListRow
              as="tr"
              key={row.deckId}
              onClick={() => run('nav.deck.open', { deckId: row.deckId })}
            >
              <td dir="auto" className="px-5 py-2.5">
                {row.path.split('::').join(' · ')}
              </td>
              <NumberCell>{format.number(row.reviews)}</NumberCell>
              <RetentionCell retention={row.retention} goal={goal} />
              <NumberCell nowrap>{format.duration(row.minutes * 60_000)}</NumberCell>
              <NumberCell edge>{format.percent(row.matureShare)}</NumberCell>
            </ListRow>
          ))}
        </tbody>
      </DataTable>
    </Panel>
  )
}
