import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { ModalFrame } from '@/components/dialogs/modal/ModalFrame'
import { NewDeckForm } from './NewDeckForm'

/** The New deck dialog, open while there is a request. */
export function NewDeckDialog({
  request,
  onClose,
}: {
  request: { parentId?: string | undefined } | null
  onClose: () => void
}) {
  const t = useT()
  const [building, setBuilding] = useState(false)
  return (
    <ModalFrame
      open={request !== null}
      title={t('newDeck.title')}
      description={t('newDeck.body')}
      width="sm:max-w-[560px]"
      phoneLayout="sheet"
      form="new-deck"
      action={t(building ? 'newDeck.build' : 'newDeck.createShort')}
      onCancel={onClose}
    >
      {request && (
        <NewDeckForm
          parentId={request.parentId ?? null}
          onClose={onClose}
          onBuilding={setBuilding}
        />
      )}
    </ModalFrame>
  )
}
