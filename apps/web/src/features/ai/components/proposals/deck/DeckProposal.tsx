import type { ProposalRow } from '@keiko/core'
import { Section } from '@/shared/ui/panel/Section'
import { useT } from '@/shared/hooks/i18n/useT'
import { ItemList } from '../items/ItemList'
import type { Impact } from '../../../lib/types'
import { DeckCards } from './DeckCards'
import { DeckFields } from './DeckFields'
import { isCard, topicOf } from '../../../lib/deckItems'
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
  const deck = impact.deck
  if (!deck) return null
  const topics = new Set(deck.topics.map((topic) => topic.path))
  const others = proposal.items.flatMap((item) => {
    const effect = impact.items.find((entry) => entry.itemId === item.itemId)
    const topic = effect && topicOf(deck, effect)
    return effect && item.itemId !== deck.itemId && !isCard(effect) && !(topic && topics.has(topic))
      ? [effect]
      : []
  })
  return (
    <div className="flex flex-col gap-5">
      <DeckFields proposal={proposal} deck={deck} />
      <ProposedDeckTopics proposal={proposal} impact={impact} deck={deck} onBrowse={onBrowse} />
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
