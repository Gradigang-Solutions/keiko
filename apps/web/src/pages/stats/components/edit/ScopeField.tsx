import type { StatsCard } from '@keiko/commands'
import { flatDecks } from '@/features/decks'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { ChoiceField } from './ChoiceField'

type Scope = StatsCard['scope']
type Kind = 'all' | 'deck' | 'topic'

const starts: Record<Kind, Scope> = { all: {}, deck: { deckId: '' }, topic: { topicId: '' } }

function kindOf(scope: Scope): Kind | undefined {
  if (!scope) return undefined
  return scope.deckId === undefined ? (scope.topicId === undefined ? 'all' : 'topic') : 'deck'
}

export function ScopeField({
  value,
  onChange,
}: {
  value: Scope
  onChange: (scope: Scope) => void
}) {
  const t = useT()
  const kind = kindOf(value)
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const options =
    kind === 'deck'
      ? flatDecks(decks ?? []).map((deck) => ({ value: deck.id, label: deck.path }))
      : (topics ?? []).map((topic) => ({ value: topic.id, label: topic.path }))
  return (
    <>
      <ChoiceField
        label={t('stats.field.scope')}
        none={t('stats.asPage')}
        value={kind}
        options={[
          { value: 'all', label: t('stats.allCards') },
          { value: 'deck', label: t('stats.oneDeck') },
          { value: 'topic', label: t('stats.oneTopic') },
        ]}
        onChange={(next) => onChange(next ? starts[next] : undefined)}
      />
      {(kind === 'deck' || kind === 'topic') && (
        <ChoiceField
          label={t(kind === 'deck' ? 'stats.deckScope' : 'stats.topicScope')}
          value={(value?.deckId ?? value?.topicId) || undefined}
          options={options}
          onChange={(id) => id && onChange(kind === 'deck' ? { deckId: id } : { topicId: id })}
        />
      )}
    </>
  )
}
