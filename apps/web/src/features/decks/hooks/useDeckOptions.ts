import type { DeckNode } from '@keiko/commands'
import type { DeckColor } from '@keiko/core'
import { flatDecks } from '../lib/flatDecks'
import { useQuery } from '@/shared/hooks/read/useQuery'

/** Read only while `wanted`: the deck list recounts due cards after each change. */
export function useDeckOptions(
  wanted = true,
): { id: string; path: string; color: DeckColor }[] | undefined {
  const decks = useQuery('deck.list', wanted ? undefined : null)
  if (!decks) return undefined
  return flatDecks<DeckNode>(decks).map(({ id, path, color }) => ({ id, path, color }))
}
