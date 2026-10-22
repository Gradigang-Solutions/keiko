import { useMinute, useQueryOrNull } from '@/lib/read'

export type Topic = NonNullable<ReturnType<typeof useTopic>>

/** Undefined while loading, null when the topic is missing. */
export function useTopic(topicId: string) {
  return useQueryOrNull('topic.get', { topicId }, [useMinute()])
}
