import { TopicChip } from '@/components/topics/TopicChip'
import { useFormat } from '@/lib/i18n/useFormat'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { PinToggle } from '../menu/PinToggle'
import { TopicMenu } from '../menu/TopicMenu'
import type { Topic } from '../useTopic'

/** The topic's chip, pin, menu (not on phone, where the header places it) and counts. */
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
