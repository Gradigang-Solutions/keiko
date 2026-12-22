import { useStatsFilter } from '@/features/stats'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from '../panels/StatsPanel'
import { deckSorts, startingSort } from './columns'
import { RankedBars } from './RankedBars'

export function DeckBars() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { card } = useStatsCard()
  const { range, goal } = useStatsFilter()
  const sort = startingSort(deckSorts, card, { by: 'reviews', descending: true })
  const column = sort.by === 'deck' ? 'reviews' : sort.by
  const pages = usePages(
    'stats.byDeck.get',
    { range, sort: deckSorts[sort.by], descending: sort.descending },
    (page) => page.decks,
    { refresh: [useMinute()], keep: true, ...(card.rows ? { pageSize: card.rows } : {}) },
  )
  const rows = pages?.rows ?? []
  const most = {
    reviews: Math.max(1, ...rows.map((row) => row.reviews)),
    time: Math.max(1, ...rows.map((row) => row.minutes)),
  }
  const figures = {
    reviews: (row: (typeof rows)[number]) => ({
      share: row.reviews / most.reviews,
      value: format.number(row.reviews),
    }),
    time: (row: (typeof rows)[number]) => ({
      share: row.minutes / most.time,
      value: format.duration(row.minutes * 60_000),
    }),
    retention: ({ retention }: (typeof rows)[number]) => ({
      share: retention ?? 0,
      value: retention === null ? '–' : format.percent(retention, 1),
      warn: retention !== null && retention < goal,
    }),
    mature: (row: (typeof rows)[number]) => ({
      share: row.matureShare,
      value: format.percent(row.matureShare),
    }),
  }
  return (
    <StatsPanel fit title={t('stats.byDeck')} detail={t(`stats.col.${column}`)}>
      <RankedBars
        pages={pages}
        rows={rows.map((row) => ({
          key: row.deckId,
          name: row.path.split('::').join(' · '),
          onOpen: () => run('nav.deck.open', { deckId: row.deckId }),
          ...figures[column](row),
        }))}
      />
    </StatsPanel>
  )
}
