import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { DeckSelect } from '@/components/DeckSelect'
import { FormDialog } from '@/components/dialogs/FormDialog'

/** Moves the selected cards to a deck. */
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
