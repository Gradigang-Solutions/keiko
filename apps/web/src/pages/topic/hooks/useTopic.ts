import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'

export type Topic = NonNullable<ReturnType<typeof useTopic>>

/** Undefined while loading, null when the topic is missing. */
export function useTopic(topicId: string) {
  return useQueryOrNull('topic.get', { topicId }, [useMinute()])
}
