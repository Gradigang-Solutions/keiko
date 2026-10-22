import type { StatsRange } from '@keiko/commands'
import { createContext, useContext } from 'react'

export type StatsScope = { deckId?: string; topicId?: string }

export type StatsFilter = { range: StatsRange; scope: StatsScope; goal: number }

export const StatsFilterContext = createContext<StatsFilter | null>(null)

export function useStatsFilter(): StatsFilter {
  const filter = useContext(StatsFilterContext)
  if (!filter) throw new Error('useStatsFilter outside StatsFilterProvider')
  return filter
}
