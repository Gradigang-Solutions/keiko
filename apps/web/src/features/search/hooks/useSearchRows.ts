import { useMemo } from 'react'
import type { DeckNode, QueryMap } from '@keiko/commands'
import { actionRows } from '../components/rows/actionRows'
import { cardRows } from '../components/rows/cardRows'
import { libraryRows } from '../components/rows/libraryRows'
import { recentRows } from '../components/rows/recentRows'
import type { Found, Row, RowContext } from '../lib/row'

export function useSearchRows({
  needle,
  found,
  topics,
  decks,
  query,
  minute,
  ask,
  context,
}: {
  needle: string
  found: Found | undefined
  topics: QueryMap['topic.list']['result'] | undefined
  decks: readonly DeckNode[] | undefined
  query: string
  minute: number
  ask: (() => void) | null
  context: RowContext
}): Row[] {
  return useMemo(() => {
    if (!needle) return recentRows(topics, decks, context)
    if (!found) return []
    return [
      ...libraryRows(found, context),
      ...cardRows(found, query, context),
      ...actionRows(found, query, ask, context),
    ]
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `context` and `ask` follow the render
  }, [needle, found, topics, decks, minute, query, ask === null])
}
