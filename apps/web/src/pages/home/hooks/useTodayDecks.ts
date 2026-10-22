import type { DeckSort } from '@keiko/commands'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function useTodayDecks(sort: DeckSort) {
  const minute = useMinute()
  return useQuery('deck.list', { today: true, sort }, [minute], true)
}

export type TodayDeck = NonNullable<ReturnType<typeof useTodayDecks>>[number]
