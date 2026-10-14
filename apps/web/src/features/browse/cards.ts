import { CommandError, type BrowseOrder, type QueryMap, type QueryOptions } from '@keiko/commands'
import { cardStatuses } from '@keiko/core'
import { useDevice } from '@/lib/deviceContext'
import { useRead } from '@/lib/read'

export type CardSummary = QueryMap['card.search']['result']['cards'][number]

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
  const { bus } = useDevice()
  const search = bus.query as (
    id: 'card.search',
    params: QueryMap['card.search']['params'],
    options: QueryOptions,
  ) => Promise<QueryMap['card.search']['result']>
  return useRead(
    async ({ synced, local }) => {
      const cards: CardSummary[] = []
      let cursor: string | null = null
      let total = 0
      try {
        do {
          const page = await search(
            'card.search',
            { query, sort, limit: PAGE, ...(cursor ? { cursor } : {}) },
            { reads: { store: synced, local } },
          )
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

/** Every card a query finds (Select all), a page of 500 at a time. */
export async function allCards(
  bus: ReturnType<typeof useDevice>['bus'],
  query: string,
): Promise<CardSummary[]> {
  const cards: CardSummary[] = []
  let cursor: string | null = null
  do {
    const page: QueryMap['card.search']['result'] = await bus.query('card.search', {
      query,
      limit: 500,
      ...(cursor ? { cursor } : {}),
    })
    cards.push(...page.cards)
    cursor = page.nextCursor
  } while (cursor)
  return cards
}

/** A query's terms as written, for the filter pills (as `parseSearch` splits them). */
export function queryTerms(query: string): { raw: string; field: string | null; value: string }[] {
  const terms: { raw: string; field: string | null; value: string }[] = []
  for (const match of query.matchAll(/(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g)) {
    const [raw, , key, quoted, bare] = match
    const value = quoted ?? bare ?? ''
    const named = key?.toLowerCase()
    // A status the parser doesn't know (`is:su` while typing) is no filter yet.
    const field =
      named === 'tag' || named === 'deck'
        ? named
        : named === 'is' && (cardStatuses as readonly string[]).includes(value.toLowerCase())
          ? named
          : null
    terms.push({ raw, field, value })
  }
  return terms
}

/** `query` with `term` added, or taken out. */
export const withTerm = (query: string, term: string) => `${query.trim()} ${term}`.trim()
export const withoutTerm = (query: string, term: string) =>
  queryTerms(query)
    .filter((t) => t.raw !== term)
    .map((t) => t.raw)
    .join(' ')

/** A deck path as a `deck:` term, quoted when it has spaces. */
export const deckTerm = (path: string) => (/\s/.test(path) ? `deck:"${path}"` : `deck:${path}`)
