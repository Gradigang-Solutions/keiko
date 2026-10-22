import { ModalFrame } from '@/shared/ui/dialogs/modal/ModalFrame'
import { useT } from '@/shared/hooks/i18n/useT'
import { NewTopicForm } from './NewTopicForm'

export function NewTopicDialog({
  request,
  onClose,
}: {
  request: { parentId?: string | undefined } | null
  onClose: () => void
}) {
  const t = useT()
  return (
    <ModalFrame
      open={request !== null}
      title={t('newTopic.title')}
      description={t('newTopic.body')}
      width="sm:max-w-[600px]"
      phoneLayout="sheet"
      form="new-topic"
      action={t('newTopic.createShort')}
      onCancel={onClose}
    >
      {request && <NewTopicForm parentId={request.parentId ?? null} onClose={onClose} />}
    </ModalFrame>
  )
}
