import { useState } from 'react'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useBrowse } from './state/useBrowse'

export type BulkDialog = 'retag' | 'move' | 'dueDate' | 'reposition' | 'noteType' | 'delete'

export function useBulkBar() {
  const { selected, clearSelected } = useBrowse()
  const chosen = [...selected]
  const [open, setOpen] = useState<BulkDialog | null>(null)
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
    oneType: typeIds.length === 1 ? typeIds[0]! : null,
    open,
    setOpen,
    onDone: clearSelected,
  }
}

export type BulkBar = ReturnType<typeof useBulkBar>
