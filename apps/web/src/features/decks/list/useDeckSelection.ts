import { useEffect } from 'react'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'
import { saveView, useView } from '@/lib/screen/views'
import { firstDeck } from './deckRows'

/**
 * Which deck the side panel shows: the route's, else the one to show first.
 * Undefined until the decks are read; `selected` is null when there are none.
 */
export function useDeckSelection(deckId: string | null): { selected: string | null } | undefined {
  const minute = useMinute()
  const decks = useQuery('deck.list', undefined, [minute])
  const last = useView('decks.selected')
  useEffect(() => {
    if (deckId) saveView('decks.selected', deckId)
  }, [deckId])
  if (!decks) return undefined
  return { selected: deckId ?? firstDeck(decks, last) }
}
