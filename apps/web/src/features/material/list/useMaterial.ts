import { useQuery } from '@/lib/read'

export type MaterialItem = NonNullable<ReturnType<typeof useMaterial>>[number]

export function useMaterial(topicId: string) {
  return useQuery('topic.material.list', { topicId })
}
