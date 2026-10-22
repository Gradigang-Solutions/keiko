import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function useRecentTopics(count: number) {
  const topics = useQuery('topic.list', { sort: 'studied' }, [useMinute()], true)
  return topics?.filter((topic) => topic.lastStudied !== null).slice(0, count)
}
