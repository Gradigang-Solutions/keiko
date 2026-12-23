import { phoneStatsCards } from '@keiko/commands'
import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { usePhone } from '@/shared/hooks/usePhone'
import type { GridLayout } from '../../lib/cardCompact'
import { StatsEditorContext } from '../../hooks/useStatsEditor'

export function StatsEditorProvider({ children }: { children: ReactNode }) {
  const phone = usePhone()
  const [editing, setEditing] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const [compacted, setCompacted] = useState<readonly string[] | null>(null)
  const grid = useRef<GridLayout | null>(null)
  const layout = useQuery('stats.layout.get', undefined)
  const short = phone && !editing && layout?.custom === false
  return (
    <StatsEditorContext.Provider
      value={{
        cards: short ? phoneStatsCards : layout?.cards,
        custom: layout?.custom ?? false,
        editing,
        added,
        layout: grid,
        compacted,
        setCompacted: (ids) =>
          setCompacted((before) => (before?.join() === ids?.join() ? before : ids)),
        setEditing,
        setAdded,
      }}
    >
      {children}
    </StatsEditorContext.Provider>
  )
}
