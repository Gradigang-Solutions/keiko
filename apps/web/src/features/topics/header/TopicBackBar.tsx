import { TOPIC_SEPARATOR, topicName } from '@keiko/core'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'

/** On phone: back to the parent topic, or to Topics from a top-level one. */
export function TopicBackBar({ topic }: { topic: { path: string } }) {
  const t = useT()
  const run = useRun()
  const topics = useQuery('topic.list', { sort: 'name' })
  const parentPath = topic.path.includes(TOPIC_SEPARATOR)
    ? topic.path.slice(0, topic.path.lastIndexOf(TOPIC_SEPARATOR))
    : null
  const parent = parentPath ? topics?.find((other) => other.path === parentPath) : undefined
  return (
    <PhoneBar
      back={{
        label: parent ? topicName(parent.path) : t('screen.topics'),
        onBack: () =>
          parent ? run('nav.topic.open', { topicId: parent.id }) : run('nav.topics.open'),
      }}
    />
  )
}
