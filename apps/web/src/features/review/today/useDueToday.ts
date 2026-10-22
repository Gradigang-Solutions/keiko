import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'

export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}
