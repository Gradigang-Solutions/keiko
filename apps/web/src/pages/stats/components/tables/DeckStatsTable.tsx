import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { DataTable } from '@/shared/ui/table/DataTable'
import { NumberCell } from '@/shared/ui/table/NumberCell'
import { sortHeaders } from '@/shared/ui/table/SortHeader'
import { TableHead } from '@/shared/ui/table/TableHead'
import { useSorting } from '@/shared/hooks/useSorting'
import { useStatsFilter } from '@/features/stats'
import { deckSorts, RetentionCell, TABLE_HEIGHT } from './columns'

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
  const header = sortHeaders(sort, toggle)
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
