import { SelectItem } from '@keiko/ui-web/components/select'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { flatDecks } from '@/lib/content/flatDecks'
import { saveView } from '@/lib/screen/views'
import { NullableSelect } from '@/components/forms/select/NullableSelect'
import { useStatsFilter, type StatsScope } from './useStatsFilter'

/** A deck or a topic to narrow the stats to; choosing one clears the other. */
export function ScopeSelects() {
  const t = useT()
  const { scope } = useStatsFilter()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  return (
    <>
      <NullableSelect
        value={scope.deckId ?? null}
        onChange={(id) => setScope(id === null ? {} : { deckId: id })}
        none={t('stats.allDecks')}
        label={t('stats.deckScope')}
        size="sm"
        className="w-auto min-w-32"
      >
        {flatDecks(decks ?? []).map((d) => (
          <SelectItem key={d.id} value={d.id}>
            <span dir="auto">{d.path}</span>
          </SelectItem>
        ))}
      </NullableSelect>
      <NullableSelect
        value={scope.topicId ?? null}
        onChange={(id) => setScope(id === null ? {} : { topicId: id })}
        none={t('stats.allTopics')}
        label={t('stats.topicScope')}
        size="sm"
        className="w-auto min-w-32"
      >
        {(topics ?? []).map((x) => (
          <SelectItem key={x.id} value={x.id}>
            <span dir="auto" className="font-mono text-ui">
              {x.path}
            </span>
          </SelectItem>
        ))}
      </NullableSelect>
    </>
  )
}

function setScope({ deckId, topicId }: StatsScope) {
  saveView('stats.scope', { ...(deckId ? { deckId } : {}), ...(topicId ? { topicId } : {}) })
}
