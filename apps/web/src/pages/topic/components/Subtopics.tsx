import { topicName } from '@keiko/core'
import { Panel } from '@/shared/ui/panel/Panel'
import { Section } from '@/shared/ui/panel/Section'
import { TopicRow } from '@/shared/ui/topics/TopicRow'
import { useRun } from '@/shared/lib/device/errors'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Topic } from '../hooks/useTopic'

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
