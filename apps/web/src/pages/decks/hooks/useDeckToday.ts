import { useQuery } from '@/shared/hooks/read/useQuery'

/** A deck's queue today. It takes the minute, so a long list of decks shares one timer. */
export function useDeckToday(deckId: string, minute: number) {
  return useQuery('review.queue.get', { scope: { deckId } }, [minute])
}
