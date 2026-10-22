import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useMinute, usePages } from '@/lib/read'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { TopicRow } from '@/components/topics/TopicRow'
import { useStatsFilter } from '../filter/useStatsFilter'

const PHONE_WEAKEST = 6

/** The phone's short list of the least mastered topics. */
export function WeakestTopics() {
  const t = useT()
  const run = useRun()
  const { range } = useStatsFilter()
  const pages = usePages(
    'stats.byTopic.get',
    { range, sort: 'weakest', withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true, pageSize: PHONE_WEAKEST },
  )
  return (
    <Section title={t('stats.weakestTopics')} heading="label">
      <Panel as="ul" clip="hidden">
        {(pages?.rows ?? []).map((row) => (
          <TopicRow
            key={row.topicId}
            name={row.path}
            mastery={row.mastery}
            chevron={false}
            onOpen={() => run('nav.topic.open', { topicId: row.topicId })}
          />
        ))}
      </Panel>
    </Section>
  )
}
