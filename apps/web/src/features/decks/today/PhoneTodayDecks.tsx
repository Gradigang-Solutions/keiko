import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { DeckTile } from '@/components/decks/DeckTile'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { ItemRow } from '@/components/rows/ItemRow'
import { DeckCount } from '../cells/DeckCount'
import { type TodayDeck, useTodayDecks } from './useTodayDecks'

/** Home's deck list on phone: the decks with most due first, with today's counts. */
export function PhoneTodayDecks() {
  const t = useT()
  const decks = useTodayDecks('due')
  if (!decks) return null
  return (
    <Section
      title={t('home.decks')}
      gap="tight"
      end={
        <div className="flex gap-3 pe-11">
          {(['home.column.new', 'decks.lrn', 'home.column.due'] as const).map((key) => (
            <span key={key} className="w-7 text-end text-micro text-ink-4">
              {t(key)}
            </span>
          ))}
        </div>
      }
    >
      <Panel clip="hidden">
        {decks.map((deck) => (
          <PhoneTodayDeckRow key={deck.id} deck={deck} />
        ))}
      </Panel>
    </Section>
  )
}

function PhoneTodayDeckRow({ deck }: { deck: TodayDeck }) {
  const run = useRun()
  return (
    <ItemRow
      icon={<DeckTile deck={deck} size={30} />}
      title={deck.name}
      end={
        <>
          <DeckCount value={deck.today?.new} kind="new" className="w-7" />
          <DeckCount value={deck.today?.learning} kind="learning" className="w-7" />
          <DeckCount value={deck.today?.review} kind="due" className="w-7" />
        </>
      }
      chevron
      onClick={() => run('nav.deck.open', { deckId: deck.id })}
    />
  )
}
