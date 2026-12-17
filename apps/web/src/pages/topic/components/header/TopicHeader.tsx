import { topicName } from '@keiko/core'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { PinToggle } from '@/features/topics'
import { TopicDot } from '@/shared/ui/TopicDot'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Topic } from '../../hooks/useTopic'
import { EditTopicDialog } from './EditTopicDialog'
import { TopicMeta } from './TopicMeta'

export function TopicHeader({
  topic,
  phone = false,
  meta = true,
}: {
  topic: Topic
  phone?: boolean
  meta?: boolean
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  return (
    <header className="flex flex-col gap-3">
      {meta && !phone && (
        <div className="flex flex-wrap items-center gap-2">
          <TopicMeta topic={topic} />
        </div>
      )}
      <div className={phone ? 'flex items-center gap-1' : 'group flex items-start gap-2'}>
        {phone && <TopicDot path={topic.path} size={3} className="me-2" />}
        <h1 dir="auto" className="min-w-0 font-serif text-display leading-[1.1] tracking-heading">
          {topic.title ?? topicName(topic.path)}
        </h1>
        {phone && <PinToggle topic={topic} className="ms-1 size-8 [&_svg]:size-4" />}
        <IconButton
          label={t('topic.editDetails')}
          size={phone ? 'md' : 'sm'}
          reveal="hover"
          className={phone ? undefined : 'mt-2'}
          onClick={() => setEditing(true)}
        >
          <Pencil className={phone ? 'size-4' : 'size-3.5'} />
        </IconButton>
      </div>
      {topic.description && (
        <p dir="auto" className="max-w-[720px] font-serif text-reading leading-reading text-ink-2">
          {topic.description}
        </p>
      )}
      <EditTopicDialog topic={topic} open={editing} onClose={() => setEditing(false)} />
    </header>
  )
}
