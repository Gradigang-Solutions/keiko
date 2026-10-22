import { topicName } from '@keiko/core'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { TopicRow } from '@/components/topics/TopicRow'
import { useRun } from '@/lib/device/errors'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import type { Topic } from '../useTopic'

/** A topic's subtopics on phone. */
export function Subtopics({ topic }: { topic: Topic }) {
  const t = useT()
  const run = useRun()
  if (topic.subtopics.length === 0) return null
  return (
    <Section title={t('topic.subtopics')} heading="label">
      <Panel as="ul" clip="hidden">
        {topic.subtopics.map((sub) => (
          <TopicRow
            key={sub.id}
            name={topicName(sub.path)}
            detail={metaLine([
              t('home.cards', { count: sub.cards }),
              ...(sub.hasMaterial ? [t('topics.hasMaterial')] : []),
            ])}
            mastery={sub.mastery}
            onOpen={() => run('nav.topic.open', { topicId: sub.id })}
          />
        ))}
      </Panel>
    </Section>
  )
}
