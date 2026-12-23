import { phoneStatsCards } from '@keiko/commands'
import { sameJson } from '@keiko/core'
import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useBack } from '@/shared/hooks/screen/useBack'
import { usePhone } from '@/shared/hooks/usePhone'
import type { GridLayout } from '../../lib/cardCompact'
import { StatsEditorContext, type StatsLayout } from '../../hooks/useStatsEditor'

export function StatsEditorProvider({ children }: { children: ReactNode }) {
  const phone = usePhone()
  const [editing, setEditing] = useState(false)
  const [start, setStart] = useState<StatsLayout | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [compacted, setCompacted] = useState<readonly string[] | null>(null)
  useBack(editing, () => setEditing(false))
  useOpenWork(editing)
  const grid = useRef<GridLayout | null>(null)
  const layout = useQuery('stats.layout.get', undefined)
  const short = phone && !editing && layout?.custom === false
  return (
    <StatsEditorContext.Provider
      value={{
        cards: short ? phoneStatsCards : layout?.cards,
        custom: layout?.custom ?? false,
        before: start && !sameJson(start, layout) ? start : null,
        editing,
        added,
        layout: grid,
        compacted,
        setCompacted: (ids) =>
          setCompacted((before) => (before?.join() === ids?.join() ? before : ids)),
        setEditing: (next) => {
          setStart(next && layout ? layout : null)
          setEditing(next)
        },
        setAdded,
      }}
    >
      {children}
    </StatsEditorContext.Provider>
  )
}
