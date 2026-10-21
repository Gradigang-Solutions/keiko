import { type BrowseOrder, CommandError } from '@keiko/commands'
import { useDevice } from '@/lib/deviceContext'
import { readPages, useQueries } from '@/lib/read'
import type { CardSummary } from '@/lib/cards'

const PAGE = 200

export function useCardPages(
  query: string,
  sort: { by: BrowseOrder; descending?: boolean | undefined },
  want: number,
): { cards: CardSummary[]; total: number; more: boolean; error: string | null } | undefined {
  return useQueries(
    async (ask) => {
      try {
        const read = await readPages(
          ask,
          'card.search',
          { query, sort },
          (p) => p.cards,
          want,
          PAGE,
        )
        return { cards: read.rows, total: read.total, more: read.more, error: null }
      } catch (error) {
        if (error instanceof CommandError && error.code === 'invalidParams') {
          return { cards: [], total: 0, more: false, error: error.message }
        }
        throw error
      }
    },
    [query, JSON.stringify(sort)],
    [want],
  )
}

export async function allCardIds(
  bus: ReturnType<typeof useDevice>['bus'],
  query: string,
): Promise<string[]> {
  const read = await readPages(
    bus.query,
    'card.search',
    { query, idsOnly: true },
    (page) => page.cardIds,
    Infinity,
    5000,
  )
  return read.rows
}
