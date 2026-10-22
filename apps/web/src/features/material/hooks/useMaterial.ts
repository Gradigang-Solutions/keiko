import { useQuery } from '@/shared/hooks/read/useQuery'

export type MaterialItem = NonNullable<ReturnType<typeof useMaterial>>[number]

export function useMaterial(topicId: string) {
  return useQuery('topic.material.list', { topicId })
}
