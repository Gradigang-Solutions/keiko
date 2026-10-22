import { useMinute, useQuery } from '@/lib/read'

/** The `count` most recently studied topics; undefined while loading. */
export function useRecentTopics(count: number) {
  const topics = useQuery('topic.list', { sort: 'studied' }, [useMinute()], true)
  return topics?.filter((topic) => topic.lastStudied !== null).slice(0, count)
}
