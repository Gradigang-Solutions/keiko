import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { DeckTile } from '@/components/decks/DeckTile'
import { ListRow } from '@/components/rows/ListRow'
import { DeckCount } from '../cells/DeckCount'
import { MatureShare } from '../cells/MatureShare'
import { StudyDeckButton } from '../cells/StudyDeckButton'
import type { TodayDeck } from './useTodayDecks'

export const TODAY_COLUMNS = 'minmax(0,1fr) 56px 56px 56px 120px 92px 40px'

/** One deck on Home's table, with today's counts. */
export function TodayDeckRow({ deck }: { deck: TodayDeck }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <ListRow
      className="grid h-[58px] items-center gap-3 px-4 hover:bg-pane"
      style={{ gridTemplateColumns: TODAY_COLUMNS }}
    >
      <button
        type="button"
        className="flex min-w-0 items-center gap-3 text-start"
        onClick={() => run('nav.deck.open', { deckId: deck.id })}
      >
        <DeckTile deck={deck} size={30} />
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="text-meta text-ink-4">
            {t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </button>
      <DeckCount value={deck.today?.new} kind="new" />
      <DeckCount value={deck.today?.learning} kind="learning" />
      <DeckCount value={deck.today?.review} kind="due" />
      <MatureShare value={deck.matureShare} narrow />
      <div className="text-ui text-ink-3 first-letter:uppercase">
        {deck.lastStudied === null ? t('home.never') : format.daysAgo(deck.lastStudied, Date.now())}
      </div>
      <StudyDeckButton deck={deck} />
    </ListRow>
  )
}
