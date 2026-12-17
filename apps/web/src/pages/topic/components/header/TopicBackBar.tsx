import { TOPIC_SEPARATOR, topicName } from '@keiko/core'
import type { ReactNode } from 'react'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function TopicBackBar({ topic, actions }: { topic: { path: string }; actions?: ReactNode }) {
  const t = useT()
  const run = useRun()
  const topics = useQuery('topic.list', { sort: 'name' })
  const parentPath = topic.path.includes(TOPIC_SEPARATOR)
    ? topic.path.slice(0, topic.path.lastIndexOf(TOPIC_SEPARATOR))
    : null
  const parent = parentPath ? topics?.find((other) => other.path === parentPath) : undefined
  return (
    <PhoneBar
      actions={actions}
      title={t('screen.topics')}
      back={{
        label: parent ? topicName(parent.path) : t('screen.topics'),
        onBack: () =>
          parent ? run('nav.topic.open', { topicId: parent.id }) : run('nav.topics.open'),
      }}
    />
  )
}
