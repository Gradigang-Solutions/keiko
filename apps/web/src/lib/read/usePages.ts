import {
  MAX_PAGE_ROWS,
  PAGE_ROWS,
  type Bus,
  type Paging,
  type PagedQueryId,
  type QueryId,
  type QueryMap,
} from '@keiko/commands'
import { useState } from 'react'
import { useLastAnswer } from './useLastAnswer'
import { useQueries, type AnyAsk, type Ask } from './useQueries'

/** A paged list's page, or the answer of a query that always pages (`card.search`). */
type PageOf<K extends QueryId> = K extends PagedQueryId
  ? QueryMap[K]['page']
  : Extract<QueryMap[K]['result'], Paging>

/** From the first page, `pageSize` rows at a time, until `wanted` are read or none are left. */
export async function readPages<K extends QueryId, Row>(
  ask: Ask | Bus['query'],
  id: K,
  params: NonNullable<QueryMap[K]['params']>,
  rowsOf: (page: PageOf<K>) => readonly Row[],
  wanted: number,
  pageSize = MAX_PAGE_ROWS,
): Promise<{ rows: Row[]; total: number; more: boolean }> {
  const rows: Row[] = []
  let total = 0
  let cursor: string | null = null
  for (let left = wanted; left > 0;) {
    const limit = Math.min(left, pageSize)
    const page = (await (ask as AnyAsk)(id, {
      ...params,
      limit,
      ...(cursor === null ? {} : { cursor }),
    })) as PageOf<K> & Paging
    rows.push(...rowsOf(page))
    total = page.total
    cursor = page.nextCursor
    if (cursor === null) break
    left -= limit
  }
  return { rows, total, more: cursor !== null }
}

export interface Pages<Row> {
  rows: Row[]
  total: number
  more: boolean
  showMore: () => void
}

// Every read asks for all the pages shown from the first, so a change shows in place, the list
// whole and in order.
export function usePages<K extends PagedQueryId, Row>(
  id: K,
  params: NonNullable<QueryMap[K]['params']> | null,
  rowsOf: (page: QueryMap[K]['page']) => readonly Row[],
  {
    pageSize = PAGE_ROWS,
    refresh = [],
    keep = false,
  }: { pageSize?: number; refresh?: readonly unknown[]; keep?: boolean } = {},
): Pages<Row> | undefined {
  const key = JSON.stringify(params)
  const [shown, setShown] = useState({ key, pages: 1 })
  const pages = shown.key === key ? shown.pages : 1
  const read = useQueries(
    async (ask) =>
      params === null
        ? undefined
        : readPages(
            ask,
            id,
            params,
            rowsOf as (page: PageOf<K>) => readonly Row[],
            pages * pageSize,
          ),
    [id, key, pages],
    refresh,
    keep && params !== null ? `pages:${id}:${key}:${pages}:${pageSize}` : undefined,
  )
  const last = useLastAnswer(read)
  if (!last) return undefined
  return {
    ...last,
    showMore: () => setShown({ key, pages: pages + 1 }),
  }
}
