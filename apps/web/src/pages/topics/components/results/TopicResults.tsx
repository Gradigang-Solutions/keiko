import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useT } from '@/shared/hooks/i18n/useT'
import { useView } from '@/shared/hooks/screen/useView'
import { useTopicList } from '../../hooks/useTopicList'
import { TopicCard } from './TopicCard'
import { TopicTable } from './TopicTable'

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
