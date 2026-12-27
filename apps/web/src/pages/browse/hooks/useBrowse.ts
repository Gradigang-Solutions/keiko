import type { BrowseColumn, BrowseOrder } from '@keiko/commands'
import { createContext, use } from 'react'
import type { CardSummary } from '@/features/cards'
import type { BrowseSelection } from './useBrowseSelection'

export type Sort = { by: BrowseOrder; descending?: boolean | undefined }

export interface Results {
  cards: CardSummary[]
  total: number
  more: boolean
  error: string | null
}

export interface BrowseState extends BrowseSelection {
  typed: string
  setTyped: (text: string) => void
  query: string
  settleQuery: () => void
  setQuery: (query: string) => void
  sort: Sort
  columns: BrowseColumn[]
  editor: { open: boolean; width: number }
  results: Results | undefined
  cards: CardSummary[]
  loadMore: () => void
  shown: string | null
  setActive: (cardId: string) => void
  step: (by: 1 | -1) => void
  editorOpen: boolean
  maximized: boolean
  toggleMaximized: () => void
  editing: string | null
  setEditing: (cardId: string | null) => void
}

export const BrowseContext = createContext<BrowseState | null>(null)

export function useBrowse(): BrowseState {
  const state = use(BrowseContext)
  if (!state) throw new Error('useBrowse outside BrowseProvider')
  return state
}

export function useBrowseLayout() {
  const { results, editorOpen, maximized } = useBrowse()
  return {
    empty: results !== undefined && results.total === 0 && !results.error,
    editorOpen,
    maximized,
  }
}
