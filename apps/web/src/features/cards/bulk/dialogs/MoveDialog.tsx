import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { DeckSelect } from '@/components/decks/DeckSelect'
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
