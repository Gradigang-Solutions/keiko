import type { QueryMap } from '@keiko/commands'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePages } from '@/shared/hooks/read/usePages'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useView } from '@/shared/hooks/screen/useView'

export type ListedTopic = QueryMap['topic.list']['page']['topics'][number]

export function useTopicList(deckId?: string) {
  const sort = useView('topics.sort')
  const filter = useView('topics.filter')
  return usePages(
    'topic.list',
    {
      sort: sort.by,
      descending: Boolean(sort.descending),
      filter,
      ...(deckId ? { deckId } : {}),
    },
    (page) => page.topics,
    { refresh: [useMinute()] },
  )
}

export function useTopicCounts(deckId?: string) {
  return useQuery('topic.count', deckId ? { deckId } : {})
}
