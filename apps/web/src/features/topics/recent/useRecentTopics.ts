import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'

export function useRecentTopics(count: number) {
  const topics = useQuery('topic.list', { sort: 'studied' }, [useMinute()], true)
  return topics?.filter((topic) => topic.lastStudied !== null).slice(0, count)
}
