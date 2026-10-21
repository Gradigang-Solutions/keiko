import { type BrowseOrder, CommandError, type QueryMap } from '@keiko/commands'
import { useDevice } from '@/lib/deviceContext'
import { useQueries } from '@/lib/read'
import type { CardSummary } from '@/lib/cards'

const PAGE = 200

/**
 * The cards a Browse query finds, in order: at least `want` of them (more are read as the list
 * scrolls), read again when the cards change. A query that doesn't parse gives its error.
 */
export function useCardPages(
  query: string,
  sort: { by: BrowseOrder; descending?: boolean | undefined },
  want: number,
): { cards: CardSummary[]; total: number; more: boolean; error: string | null } | undefined {
  return useQueries(
    async (ask) => {
      const cards: CardSummary[] = []
      let cursor: string | null = null
      let total = 0
      try {
        do {
          const page: QueryMap['card.search']['result'] = await ask('card.search', {
            query,
            sort,
            limit: PAGE,
            ...(cursor ? { cursor } : {}),
          })
          cards.push(...page.cards)
          total = page.total
          cursor = page.nextCursor
        } while (cursor && cards.length < want)
      } catch (error) {
        if (error instanceof CommandError && error.code === 'invalidParams') {
          return { cards: [], total: 0, more: false, error: error.message }
        }
        throw error
      }
      return { cards, total, more: cursor !== null, error: null }
    },
    [query, JSON.stringify(sort)],
    [want],
  )
}

/** The ids of every card a query finds (Select all), a page of 5000 at a time. */
export async function allCardIds(
  bus: ReturnType<typeof useDevice>['bus'],
  query: string,
): Promise<string[]> {
  const ids: string[] = []
  let cursor: string | null = null
  do {
    const page: QueryMap['card.search']['result'] = await bus.query('card.search', {
      query,
      idsOnly: true,
      limit: 5000,
      ...(cursor ? { cursor } : {}),
    })
    ids.push(...page.cardIds)
    cursor = page.nextCursor
  } while (cursor)
  return ids
}
