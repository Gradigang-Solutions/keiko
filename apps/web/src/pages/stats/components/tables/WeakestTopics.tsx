import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { Panel } from '@/shared/ui/panel/Panel'
import { Section } from '@/shared/ui/panel/Section'
import { TopicRow } from '@/shared/ui/topics/TopicRow'
import { useStatsFilter } from '@/features/stats'

const PHONE_WEAKEST = 6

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
