import { useState } from 'react'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { DeckSelect } from '@/components/decks/DeckSelect'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { useSubtree } from '../deckTree'

/** Moves a deck under another one, or to the top level. */
export function MoveDeckDialog({
  deck,
  open,
  onClose,
}: {
  deck: { id: string; parentId: string | null }
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const long = useLongChanges()
  const [parentId, setParentId] = useState<string | null>(deck.parentId)
  const subtree = useSubtree(deck.id)
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('decks.moveTitle')}
      description={t('decks.moveBody')}
      submitLabel={t('decks.move')}
      submitDisabled={parentId === deck.parentId}
      onSubmit={() =>
        void long
          .run('deck.move', { deckId: deck.id, parentId })
          // Cancelled: nothing moved, so it stays open.
          .then((moved) => moved && onClose())
          .catch((error: unknown) => reportFailure(t, error))
      }
    >
      <DeckSelect
        value={parentId}
        onChange={setParentId}
        none={t('newDeck.topLevel')}
        exclude={subtree}
      />
    </FormDialog>
  )
}
