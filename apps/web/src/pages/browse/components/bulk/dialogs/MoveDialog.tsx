import { useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeckSelect } from '@/shared/ui/DeckSelect'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'

export function MoveDialog({
  cardIds,
  open,
  onClose,
}: {
  cardIds: string[]
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [deckId, setDeckId] = useState<string | null>(null)
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.moveTitle', { count: cardIds.length })}
      description={t('browse.moveBody')}
      submitLabel={t('browse.move')}
      submitDisabled={!deckId}
      onSubmit={() =>
        deckId &&
        void bus
          .execute('card.move', { cardIds, deckId })
          .then(onClose)
          .catch((error: unknown) => reportFailure(t, error))
      }
      gap="4"
    >
      <DeckSelect value={deckId} onChange={setDeckId} />
    </FormDialog>
  )
}
