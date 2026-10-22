import { useEffect } from 'react'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { firstDeck } from '../lib/deckRows'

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
