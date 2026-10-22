import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useTopicEdits } from '../../hooks/useTopicEdits'
import type { MenuTopic } from './TopicMenuItems'

export function DeleteTopicDialog({
  topic,
  open,
  onClose,
}: {
  topic: MenuTopic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const edits = useTopicEdits()
  const cards = useQuery('topic.get', open ? { topicId: topic.id } : null)?.cards ?? 0
  return (
    <Confirm
      open={open}
      onOpenChange={(on) => !on && onClose()}
      title={t('topic.deleteTitle', { topic: topic.path })}
      body={`${cards > 0 ? `${t('topic.deleteCards', { count: cards })} ` : ''}${t('topic.deleteBody')}`}
      action={t('topic.delete')}
      destructive
      onConfirm={() => edits.remove(topic.id)}
    />
  )
}
