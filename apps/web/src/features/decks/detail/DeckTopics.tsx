import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { TextLink } from '@/components/buttons/TextLink'
import { Meter } from '@/components/figures/Meter'
import { Section } from '@/components/panel/Section'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { DetailRow } from './DetailRow'

/** A deck's top topics, with the mastery of those that match a known topic. */
export function DeckTopics({
  deck,
  phone,
}: {
  deck: { id: string; topics: number; topTopics: readonly { path: string; cards: number }[] }
  phone: boolean
}) {
  const t = useT()
  const run = useRun()
  const topics = useQuery('topic.list', { sort: 'name' })
  if (deck.topTopics.length === 0) return null
  const known = new Map((topics ?? []).map((topic) => [topic.path, topic]))
  return (
    <Section
      title={t('decks.topics')}
      heading="label"
      end={
        <TextLink onClick={() => run('nav.topics.open', { deckId: deck.id })}>
          {t('decks.allTopics', { count: deck.topics })}
        </TextLink>
      }
    >
      {deck.topTopics.map((topic) => {
        const match = known.get(topic.path)
        return (
          <DetailRow
            key={topic.path}
            disabled={!match}
            onClick={() => match && run('nav.topic.open', { topicId: match.id })}
          >
            <span dir="auto" className="min-w-0 flex-1 truncate font-mono text-ui">
              {topic.path}
            </span>
            <span className="text-meta text-ink-4">{t('home.cards', { count: topic.cards })}</span>
            {match && <Meter value={match.mastery / 100} fill="bg-green" className="w-16" />}
            {phone && <ChevronForward />}
          </DetailRow>
        )
      })}
    </Section>
  )
}
