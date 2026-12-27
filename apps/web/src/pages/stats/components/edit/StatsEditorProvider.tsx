import { phoneStatsCards } from '@keiko/commands'
import { sameJson } from '@keiko/core'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useBack } from '@/shared/hooks/screen/useBack'
import { usePhone } from '@/shared/hooks/usePhone'
import type { GridLayout } from '../../lib/cardCompact'
import { StatsEditorContext, type StatsEditor, type StatsLayout } from '../../hooks/useStatsEditor'

export function StatsEditorProvider({ children }: { children: ReactNode }) {
  const phone = usePhone()
  const [editing, setEditing] = useState(false)
  const [start, setStart] = useState<StatsLayout | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [compacted, setCompacted] = useState<readonly string[] | null>(null)
  useOpenWork(editing)
  const grid = useRef<GridLayout | null>(null)
  const layout = useQuery('stats.layout.get', undefined)
  const edit = useCallback(
    (next: boolean) => {
      setStart(next && layout ? layout : null)
      setEditing(next)
    },
    [layout],
  )
  useBack(editing, () => edit(false))
  const short = phone && !editing && layout?.custom === false
  const editor = useMemo<StatsEditor>(
    () => ({
      cards: short ? phoneStatsCards : layout?.cards,
      custom: layout?.custom ?? false,
      before: start && !sameJson(start, layout) ? start : null,
      editing,
      added,
      layout: grid,
      compacted,
      setCompacted: (ids) =>
        setCompacted((before) => (before?.join() === ids?.join() ? before : ids)),
      setEditing: edit,
      setAdded,
    }),
    [short, layout, start, editing, added, compacted, edit],
  )
  return <StatsEditorContext.Provider value={editor}>{children}</StatsEditorContext.Provider>
}
