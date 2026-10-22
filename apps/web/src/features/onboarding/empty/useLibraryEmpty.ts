import { useMinute, useQuery } from '@/lib/read'
import { usePhone } from '@/lib/phone'
import { useView } from '@/lib/views'

/** Whether every deck is empty; undefined until known. Asks what Home's deck list asks, so the device shares it. */
export function useLibraryEmpty(): boolean | undefined {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)
  return decks?.every((deck) => deck.total === 0)
}
