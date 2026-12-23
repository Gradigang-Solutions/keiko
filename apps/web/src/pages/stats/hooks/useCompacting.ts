import { useRef, type RefObject } from 'react'
import { compacted } from '../lib/cardCompact'
import { gridSpans } from '../lib/cardFlow'
import { useStatsEditor } from './useStatsEditor'

export function useCompacting(grid: RefObject<HTMLElement | null>, ids: readonly string[]) {
  const { editing, layout: shared, setCompacted } = useStatsEditor()
  const seen = useRef('')
  return () => {
    if (!editing) return
    const layout = grid.current && gridSpans(grid.current)
    const complete = layout && layout.spans.length === ids.length
    shared.current = complete ? { ids, ...layout } : null
    const key = JSON.stringify([ids, layout])
    if (key === seen.current) return
    seen.current = key
    setCompacted(complete ? compacted(ids, layout.spans, layout.columns) : null)
  }
}
