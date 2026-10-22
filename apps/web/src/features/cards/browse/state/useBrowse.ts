import { use } from 'react'
import { BrowseContext, type BrowseState } from './BrowseProvider'

/** The Browse state, for the pieces inside `BrowseProvider`. */
export function useBrowse(): BrowseState {
  const state = use(BrowseContext)
  if (!state) throw new Error('useBrowse outside BrowseProvider')
  return state
}

/** What the Browse page's arrangement depends on. */
export function useBrowseLayout() {
  const { results, editorOpen, maximized } = useBrowse()
  return {
    empty: results !== undefined && results.total === 0 && !results.error,
    editorOpen,
    maximized,
  }
}
