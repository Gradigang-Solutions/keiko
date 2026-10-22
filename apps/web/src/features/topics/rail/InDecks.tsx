import { DeckTile } from '@/components/decks/DeckTile'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import type { Topic } from '../useTopic'

export function InDecks({ topic }: { topic: Topic }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.inDecksTitle')} count={topic.decks.length} size="body" />
      {topic.decks.length === 0 ? (
        <EmptyNote align="start">{t('topic.noDecks')}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1">
          {topic.decks.map((deck) => (
            <li key={deck.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-md py-1 text-start text-ui hover:bg-pane"
                onClick={() => run('nav.deck.open', { deckId: deck.id })}
              >
                <DeckTile deck={deck} size={24} />
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {deck.name}
                </span>
                <span className="font-mono text-meta text-ink-4">{format.number(deck.cards)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
