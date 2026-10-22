import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}
