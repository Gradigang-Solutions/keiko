import type { QueryMap } from '@keiko/commands'
import { useMinute } from '@/lib/read/useMinute'
import { usePages } from '@/lib/read/usePages'
import { useQuery } from '@/lib/read/useQuery'
import { useView } from '@/lib/screen/views'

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
