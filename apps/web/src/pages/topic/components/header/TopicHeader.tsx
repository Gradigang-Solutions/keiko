import { topicName } from '@keiko/core'
import { Pencil } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Topic } from '../../hooks/useTopic'
import { EditTopicDialog } from './EditTopicDialog'
import { TopicMeta } from './TopicMeta'

export function TopicHeader({
  topic,
  phone = false,
  meta = true,
  actions,
}: {
  topic: Topic
  phone?: boolean
  meta?: boolean
  actions?: ReactNode
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  return (
    <header className="flex flex-col gap-3">
      {meta && (
        <div className="flex flex-wrap items-center gap-2">
          <TopicMeta topic={topic} phone={phone} />
          {actions && <div className="ms-auto flex items-center">{actions}</div>}
        </div>
      )}
      <div className="group flex items-start gap-2">
        <h1 dir="auto" className="font-serif text-display leading-[1.1] tracking-heading">
          {topic.title ?? topicName(topic.path)}
        </h1>
        <IconButton
          label={t('topic.editDetails')}
          size="sm"
          reveal="hover"
          className="mt-2"
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-3.5" />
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
