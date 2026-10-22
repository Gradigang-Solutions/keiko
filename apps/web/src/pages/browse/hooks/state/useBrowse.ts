import { use } from 'react'
import { BrowseContext, type BrowseState } from '../../components/BrowseProvider'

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
