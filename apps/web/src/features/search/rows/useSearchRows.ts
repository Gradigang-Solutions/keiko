import { useMemo } from 'react'
import type { QueryMap } from '@keiko/commands'
import type { DeckNode } from '@/lib/decks'
import { actionRows } from './actionRows'
import { cardRows } from './cardRows'
import { libraryRows } from './libraryRows'
import { recentRows } from './recentRows'
import type { Found, Row, RowContext } from './row'

/** The rows the search list shows: recent places before typing, then what was found. */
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
