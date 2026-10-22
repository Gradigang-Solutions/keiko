import type { DeckSort } from '@keiko/commands'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'

export function useTodayDecks(sort: DeckSort) {
  const minute = useMinute()
  return useQuery('deck.list', { today: true, sort }, [minute], true)
}

export type TodayDeck = NonNullable<ReturnType<typeof useTodayDecks>>[number]
