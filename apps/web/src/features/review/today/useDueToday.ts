import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'

/** Cards due today across the library, for Due today, the sidebar and the tab bar. */
export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}
