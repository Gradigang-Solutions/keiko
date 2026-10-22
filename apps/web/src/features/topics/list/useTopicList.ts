import type { QueryMap } from '@keiko/commands'
import { useMinute } from '@/lib/read/useMinute'
import { usePages } from '@/lib/read/usePages'
import { useQuery } from '@/lib/read/useQuery'
import { useView } from '@/lib/screen/views'

export type ListedTopic = QueryMap['topic.list']['page']['topics'][number]

/** The topics in the saved order and filter, a page at a time; kept until a new order is read. */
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

/** How many topics there are: all, with material and without. */
export function useTopicCounts(deckId?: string) {
  return useQuery('topic.count', deckId ? { deckId } : {})
}
