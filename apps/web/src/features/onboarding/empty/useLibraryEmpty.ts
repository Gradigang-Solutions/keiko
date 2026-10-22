import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'
import { usePhone } from '@/lib/screen/usePhone'
import { useView } from '@/lib/screen/views'

/** Whether every deck is empty; undefined until known. Asks what Home's deck list asks, so the device shares it. */
export function useLibraryEmpty(): boolean | undefined {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)
  return decks?.every((deck) => deck.total === 0)
}
