import { ShowMore } from '@/components/buttons/ShowMore'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { useT } from '@/lib/i18n/useT'
import { useView } from '@/lib/screen/views'
import { useTopicList } from '../list/useTopicList'
import { TopicCard } from './TopicCard'
import { TopicTable } from './TopicTable'

/** The topics as a grid or a table, then Show more. */
export function TopicResults({ deckId }: { deckId?: string | undefined }) {
  const t = useT()
  const topics = useTopicList(deckId)
  const view = useView('topics.view')
  if (!topics) return null
  return (
    <div className="min-w-0 flex-1">
      {view === 'list' ? (
        <TopicTable topics={topics.rows} />
      ) : topics.rows.length === 0 ? (
        <EmptyNote space="roomy">{t('topics.noMatch')}</EmptyNote>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
          {topics.rows.map((topic) => (
            <TopicCard key={topic.id} topic={topic} />
          ))}
        </div>
      )}
      <ShowMore pages={topics} />
    </div>
  )
}
