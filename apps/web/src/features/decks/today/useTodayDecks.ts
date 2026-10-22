import type { DeckSort } from '@keiko/commands'
import { useMinute, useQuery } from '@/lib/read'

/** The top-level decks with today's counts, read again each minute. */
export function useTodayDecks(sort: DeckSort) {
  const minute = useMinute()
  return useQuery('deck.list', { today: true, sort }, [minute], true)
}

export type TodayDeck = NonNullable<ReturnType<typeof useTodayDecks>>[number]
