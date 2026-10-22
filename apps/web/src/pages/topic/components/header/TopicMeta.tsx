import { TopicChip } from '@/shared/ui/topics/TopicChip'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { PinToggle } from '@/features/topics'
import { TopicMenu } from '../TopicMenu'
import type { Topic } from '../../hooks/useTopic'

export function TopicMeta({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const format = useFormat()
  return (
    <>
      <TopicChip path={topic.path} surface />
      <PinToggle topic={topic} className="size-7 [&_svg]:size-3.5" />
      {!phone && <TopicMenu topic={topic} />}
      <span className="min-w-0 truncate text-ui text-ink-4">
        {metaLine([
          ...(topic.subtopics.length > 0
            ? [t('topic.subtopicCount', { count: topic.subtopics.length })]
            : []),
          t('topic.updated', { when: format.daysAgo(topic.updatedAt, Date.now()) }),
        ])}
      </span>
    </>
  )
}
