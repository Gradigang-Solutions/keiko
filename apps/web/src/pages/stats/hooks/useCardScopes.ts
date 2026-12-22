import type { StatsCard } from '@keiko/commands'
import { flatDecks } from '@/features/decks'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'

export interface CardScope {
  caption: string | null
  gone: boolean
}

export function useCardScopes(cards: readonly StatsCard[]): (card: StatsCard) => CardScope {
  const t = useT()
  const decks = useQuery('deck.list', cards.some((card) => card.scope?.deckId) ? undefined : null)
  const topics = useQuery(
    'topic.list',
    cards.some((card) => card.scope?.topicId) ? { sort: 'name' } : null,
  )
  return ({ scope, range }) => {
    const deck = scope?.deckId && flatDecks(decks ?? []).find((d) => d.id === scope.deckId)?.path
    const topic = scope?.topicId && topics?.find((x) => x.id === scope.topicId)?.path
    const everything = scope && !scope.deckId && !scope.topicId ? t('stats.allCards') : null
    const parts = [deck || topic || everything, range ? t(`stats.range.${range}`) : null]
    return {
      caption: parts.filter(Boolean).join(' · ') || null,
      gone: Boolean((scope?.deckId && decks && !deck) || (scope?.topicId && topics && !topic)),
    }
  }
}
