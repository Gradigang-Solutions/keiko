import type { StatsCard } from '@keiko/commands'
import { flatDecks } from '@/features/decks'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useQueries, type Ask } from '@/shared/hooks/read/useQueries'
import { useQuery } from '@/shared/hooks/read/useQuery'

export interface CardScope {
  caption: string | null
  gone: boolean
}

async function pathOf(ask: Ask, topicId: string): Promise<string | null> {
  try {
    return (await ask('topic.get', { topicId })).path
  } catch (error) {
    if ((error as { code?: string }).code === 'notFound') return null
    throw error
  }
}

export function useCardScopes(cards: readonly StatsCard[]): (card: StatsCard) => CardScope {
  const t = useT()
  const decks = useQuery('deck.list', cards.some((card) => card.scope?.deckId) ? undefined : null)
  const topicIds = [...new Set(cards.flatMap((card) => card.scope?.topicId ?? []))]
  const topics = useLastAnswer(
    useQueries(
      async (ask) =>
        new Map(
          await Promise.all(
            topicIds.map(async (topicId) => [topicId, await pathOf(ask, topicId)] as const),
          ),
        ),
      [topicIds.join()],
    ),
  )
  return ({ scope, range }) => {
    const deck = scope?.deckId && flatDecks(decks ?? []).find((d) => d.id === scope.deckId)?.path
    const topic = scope?.topicId && topics?.get(scope.topicId)
    const everything = scope && !scope.deckId && !scope.topicId ? t('stats.allCards') : null
    const parts = [deck || topic || everything, range ? t(`stats.range.${range}`) : null]
    return {
      caption: parts.filter(Boolean).join(' · ') || null,
      gone: Boolean(
        (scope?.deckId && decks && !deck) ||
        (scope?.topicId && topics?.get(scope.topicId) === null),
      ),
    }
  }
}
