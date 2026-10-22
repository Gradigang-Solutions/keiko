import { useState } from 'react'
import { useQueries } from '@/lib/read/useQueries'
import { useBrowse } from '../browse/state/useBrowse'

export type BulkDialog = 'retag' | 'move' | 'dueDate' | 'reposition' | 'noteType' | 'delete'

/** The selected cards as the store has them now, and the bulk dialog open on them. */
export function useBulkBar() {
  const { selected, clearSelected } = useBrowse()
  const chosen = [...selected]
  const [open, setOpen] = useState<BulkDialog | null>(null)
  // Read from the store, so a suspend, type change or delete since selecting shows at once.
  const cards =
    useQueries(
      async (ask) =>
        (await ask('card.list', { cardIds: chosen })).flatMap((card) =>
          card && !card.deleted ? [card] : [],
        ),
      [chosen.join(' ')],
    ) ?? []
  const typeIds = [...new Set(cards.flatMap((card) => (card.noteTypeId ? [card.noteTypeId] : [])))]
  return {
    cardIds: cards.map((card) => card.id),
    noteIds: [...new Set(cards.map((card) => card.noteId))],
    suspended: cards.length > 0 && cards.every((card) => card.suspended),
    buried: cards.length > 0 && cards.every((card) => card.buried),
    /** The note type, when the cards share one. */
    oneType: typeIds.length === 1 ? typeIds[0]! : null,
    open,
    setOpen,
    /** After the cards are deleted. */
    onDone: clearSelected,
  }
}

export type BulkBar = ReturnType<typeof useBulkBar>
