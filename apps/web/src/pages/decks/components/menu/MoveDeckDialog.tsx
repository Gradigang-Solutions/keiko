import { useState } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeckSelect } from '@/features/decks'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { useSubtree } from '../../hooks/useDeckNode'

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
