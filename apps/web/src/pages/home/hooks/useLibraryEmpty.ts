import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { usePhone } from '@/shared/hooks/usePhone'
import { useView } from '@/shared/hooks/screen/useView'

/** Whether every deck is empty; undefined until known. Asks what Home's deck list asks, so the device shares it. */
export function useLibraryEmpty(): boolean | undefined {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)
  return decks?.every((deck) => deck.total === 0)
}
