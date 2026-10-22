import type { ProposalRow } from '@keiko/core'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { Pill } from '@/components/controls/Pill'
import { ListRow } from '@/components/rows/ListRow'
import { useT } from '@/lib/i18n/useT'
import { ItemList } from '../items/ItemList'
import type { DeckImpact, Impact } from '../types'
import { topicOf } from './deckItems'

/** The deck's topics, new or existing, with what each gets. */
export function ProposedDeckTopics({
  proposal,
  impact,
  deck,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  deck: DeckImpact
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const line = useTopicLine()
  if (deck.topics.length === 0) return null
  return (
    <Section
      title={t('ask.deck.topics')}
      heading="small"
      note={<span className="text-meta text-ink-4">{t('ask.deck.topicsHint')}</span>}
    >
      <Panel as="ul" clip="hidden" size="sm">
        {deck.topics.map((topic) => {
          const items = impact.items.filter((item) => topicOf(deck, item) === topic.path)
          return (
            <ListRow as="li" key={topic.path} className="flex flex-col gap-0.5 px-3.5 py-2.5">
              <span className="flex items-center gap-2">
                <span dir="ltr" className="min-w-0 truncate font-mono text-ui text-ink-1">
                  {topic.path}
                </span>
                <Pill mono caps tone={topic.new ? 'ok' : 'neutral'}>
                  {t(topic.new ? 'ask.deck.newTopic' : 'ask.deck.existing')}
                </Pill>
              </span>
              <span dir="auto" className="text-ui text-ink-3">
                {line(topic)}
              </span>
              {items.length > 0 && (
                <ItemList
                  proposal={proposal}
                  impact={impact}
                  only={items}
                  onBrowse={onBrowse}
                  className="mt-2 gap-2"
                />
              )}
            </ListRow>
          )
        })}
      </Panel>
    </Section>
  )
}

function useTopicLine() {
  const t = useT()
  return (topic: DeckImpact['topics'][number]): string => {
    const gets = [
      ...topic.material.map((material) =>
        material.kind === 'note'
          ? t('ask.deck.getsNote', { title: material.title })
          : t('ask.deck.getsFile', { title: material.title }),
      ),
      ...(topic.summary ? [t('ask.deck.getsSummary')] : []),
    ]
    const cards = t('ask.deck.topicCards', { count: topic.cards })
    return gets.length > 0 ? `${t('ask.deck.gets', { what: gets.join(', ') })} · ${cards}` : cards
  }
}
