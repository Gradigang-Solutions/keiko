import { useEffect, type ReactNode } from 'react'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery, useQueryOrNull } from '@/lib/read/useQuery'
import { saveView, useView } from '@/lib/screen/views'
import { StatsFilterContext } from './useStatsFilter'

/** The range, scope and retention goal every Stats piece reads. */
export function StatsFilterProvider({ children }: { children: ReactNode }) {
  const range = useView('stats.range')
  const scope = useView('stats.scope')
  // A deck or topic gone since it was chosen: everything instead.
  const summary = useQueryOrNull('stats.summary.get', { range, scope }, [useMinute()])
  const shown = summary === null ? {} : scope
  const goal = (useQuery('settings.get', { section: 'review' })?.['review.retention'] ??
    0.9) as number
  useEffect(() => {
    if (summary === null && (scope.deckId || scope.topicId)) saveView('stats.scope', {})
  }, [summary, scope])
  return (
    <StatsFilterContext.Provider value={{ range, scope: shown, goal }}>
      {children}
    </StatsFilterContext.Provider>
  )
}
