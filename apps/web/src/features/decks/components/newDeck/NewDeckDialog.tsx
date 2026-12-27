import { useState } from 'react'
import { useAiEnabled } from '@/shared/hooks/useAiEnabled'
import { useT } from '@/shared/hooks/i18n/useT'
import { ModalFrame } from '@/shared/ui/dialogs/modal/ModalFrame'
import { NewDeckForm } from './NewDeckForm'
import type { Start } from './StartChoice'

export function NewDeckDialog({
  request,
  onClose,
}: {
  request: { parentId?: string | undefined } | null
  onClose: () => void
}) {
  const t = useT()
  const ai = useAiEnabled()
  const [start, setStart] = useState<Start>('empty')
  const building = ai && start === 'ai'
  const close = () => {
    setStart('empty')
    onClose()
  }
  return (
    <ModalFrame
      open={request !== null}
      title={t('newDeck.title')}
      description={t('newDeck.body')}
      size="form"
      phoneLayout="sheet"
      form="new-deck"
      action={t(building ? 'newDeck.build' : 'newDeck.createShort')}
      onCancel={close}
    >
      {request && (
        <NewDeckForm
          parentId={request.parentId ?? null}
          building={building}
          onStart={setStart}
          onClose={close}
        />
      )}
    </ModalFrame>
  )
}
