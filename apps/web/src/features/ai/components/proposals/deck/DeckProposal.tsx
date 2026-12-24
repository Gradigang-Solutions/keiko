import type { ProposalRow } from '@keiko/core'
import { Section } from '@/shared/ui/panel/Section'
import { useT } from '@/shared/hooks/i18n/useT'
import { ItemList } from '../items/ItemList'
import type { Impact } from '../../../lib/types'
import { DeckCards } from './DeckCards'
import { topicOf } from '../../../lib/deckItems'
import { ProposedDeckTopics } from './ProposedDeckTopics'

export function DeckProposal({
  proposal,
  impact,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const { deck } = impact
  const topics = new Set(deck?.topics.map((topic) => topic.path))
  const inDecks = new Set(
    impact.decks.flatMap((entry) => [entry.itemId, ...entry.added, ...entry.corrected]),
  )
  const others = impact.items.filter((item) => {
    const topic = deck && topicOf(deck, item)
    return !inDecks.has(item.itemId) && !(topic && topics.has(topic))
  })
  return (
    <div className="flex flex-col gap-5">
      {deck && (
        <ProposedDeckTopics proposal={proposal} impact={impact} deck={deck} onBrowse={onBrowse} />
      )}
      <DeckCards proposal={proposal} impact={impact} />
      {others.length > 0 && (
        <Section title={t('ask.deck.otherChanges')} heading="small">
          <ItemList
            proposal={proposal}
            impact={impact}
            only={others}
            onBrowse={onBrowse}
            className="gap-2.5"
          />
        </Section>
      )}
    </div>
  )
}
