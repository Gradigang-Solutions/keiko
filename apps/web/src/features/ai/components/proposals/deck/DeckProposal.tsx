import type { ProposalRow } from '@keiko/core'
import type { Impact } from '../../../lib/types'
import { DeckCards } from './DeckCards'
import { OtherChanges } from './OtherChanges'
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
        <OtherChanges proposal={proposal} impact={impact} items={others} onBrowse={onBrowse} />
      )}
    </div>
  )
}
