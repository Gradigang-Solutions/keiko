import { useEffect, useMemo, type ReactNode } from 'react'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { StatsFilterContext } from '@/features/stats'

const EVERYTHING = {}

export function StatsFilterProvider({ children }: { children: ReactNode }) {
  const range = useView('stats.range')
  const scope = useView('stats.scope')
  // A deck or topic gone since it was chosen: everything instead.
  const summary = useQueryOrNull('stats.summary.get', { range, scope }, [useMinute()])
  const shown = summary === null ? EVERYTHING : scope
  const goal = (useQuery('settings.get', { section: 'review' })?.['review.retention'] ??
    0.9) as number
  useEffect(() => {
    if (summary === null && (scope.deckId || scope.topicId)) saveView('stats.scope', {})
  }, [summary, scope])
  const filter = useMemo(() => ({ range, scope: shown, goal }), [range, shown, goal])
  return <StatsFilterContext.Provider value={filter}>{children}</StatsFilterContext.Provider>
}
