import type { StatsCard } from '@keiko/commands'
import { createContext, useContext, type RefObject } from 'react'
import type { GridLayout } from '../lib/cardCompact'

export interface StatsLayout {
  custom: boolean
  cards: readonly StatsCard[]
}

export interface StatsEditor {
  cards: readonly StatsCard[] | undefined
  custom: boolean
  before: StatsLayout | null
  editing: boolean
  added: string | null
  layout: RefObject<GridLayout | null>
  compacted: readonly string[] | null
  setCompacted: (statsCardIds: readonly string[] | null) => void
  setEditing: (editing: boolean) => void
  setAdded: (statsCardId: string | null) => void
}

export const StatsEditorContext = createContext<StatsEditor | null>(null)

export function useStatsEditor(): StatsEditor {
  const editor = useContext(StatsEditorContext)
  if (!editor) throw new Error('useStatsEditor outside StatsEditorProvider')
  return editor
}
