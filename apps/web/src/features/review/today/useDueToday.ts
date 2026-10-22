import { useMinute, useQuery } from '@/lib/read'

/** Cards due today across the library, for Due today, the sidebar and the tab bar. */
export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}
