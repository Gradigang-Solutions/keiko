import { SelectItem } from '@keiko/ui-web/components/select'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { flatDecks } from '@/features/decks'
import { saveView } from '@/shared/lib/screen/views'
import { NullableSelect } from '@/shared/ui/forms/NullableSelect'
import { useStatsFilter, type StatsScope } from '@/features/stats'

export function ScopeSelects() {
  const t = useT()
  const { scope } = useStatsFilter()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  return (
    <div className="flex gap-2 max-sm:w-full">
      <NullableSelect
        value={scope.deckId ?? null}
        onChange={(id) => setScope(id === null ? {} : { deckId: id })}
        none={t('stats.allDecks')}
        label={t('stats.deckScope')}
        size="sm"
        className="w-auto min-w-32 max-sm:min-w-0 max-sm:flex-1"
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
        className="w-auto min-w-32 max-sm:min-w-0 max-sm:flex-1"
      >
        {(topics ?? []).map((x) => (
          <SelectItem key={x.id} value={x.id}>
            <span dir="auto" className="font-mono text-ui">
              {x.path}
            </span>
          </SelectItem>
        ))}
      </NullableSelect>
    </div>
  )
}

function setScope({ deckId, topicId }: StatsScope) {
  saveView('stats.scope', { ...(deckId ? { deckId } : {}), ...(topicId ? { topicId } : {}) })
}
