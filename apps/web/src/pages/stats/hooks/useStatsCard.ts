import type { StatsCard } from '@keiko/commands'
import { createContext, useContext } from 'react'

export interface ShownCard {
  card: StatsCard
  caption: string | null
  pixels: number
  onContent: (pixels: number) => void
}

export const StatsCardContext = createContext<ShownCard | null>(null)

export function useStatsCard(): ShownCard {
  const shown = useContext(StatsCardContext)
  if (!shown) throw new Error('useStatsCard outside a stats card')
  return shown
}
