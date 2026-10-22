import { useT } from '@/lib/i18n/useT'
import { ModalFrame } from '@/components/dialogs/modal/ModalFrame'
import { NewCardForm } from './NewCardForm'

export interface NewCardRequest {
  deckId?: string | undefined
  topicIds?: string[] | undefined
  front?: string | undefined
  highlightId?: string | undefined
}

/** The New card dialog, open while there's a request. */
export function NewCardDialog({
  request,
  onClose,
}: {
  request: NewCardRequest | null
  onClose: () => void
}) {
  const t = useT()
  return (
    <ModalFrame
      open={request !== null}
      title={t('newCard.title')}
      description={t('newCard.body')}
      width="sm:max-w-[720px]"
      phoneLayout="full"
      form="new-card"
      action={t('newCard.addShort')}
      onCancel={onClose}
    >
      {request && <NewCardForm request={request} onClose={onClose} />}
    </ModalFrame>
  )
}
