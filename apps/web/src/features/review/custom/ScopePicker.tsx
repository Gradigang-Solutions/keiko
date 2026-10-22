import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { flatDecks } from '@/lib/content/flatDecks'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import type { ScopeKind } from './customSession'

export interface ScopeFields {
  kind: ScopeKind
  deckId: string
  topicId: string
  query: string
}

/** The scope's kind, then the deck, topic or search it needs. */
export function ScopePicker({
  value,
  onChange,
}: {
  value: ScopeFields
  onChange: (change: Partial<ScopeFields>) => void
}) {
  const t = useT()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  return (
    <div className="flex flex-wrap gap-2">
      <Select value={value.kind} onValueChange={(kind) => onChange({ kind: kind as ScopeKind })}>
        <SelectTrigger className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(['all', 'deck', 'topic', 'search'] as const).map((kind) => (
            <SelectItem key={kind} value={kind}>
              {t(`custom.scope.${kind}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value.kind === 'deck' && (
        <Select value={value.deckId} onValueChange={(deckId) => onChange({ deckId })}>
          <SelectTrigger className="min-w-0 flex-1">
            <SelectValue placeholder={t('custom.chooseDeck')} />
          </SelectTrigger>
          <SelectContent>
            {flatDecks(decks ?? []).map((deck) => (
              <SelectItem key={deck.id} value={deck.id}>
                <span dir="auto">{deck.path}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {value.kind === 'topic' && (
        <Select value={value.topicId} onValueChange={(topicId) => onChange({ topicId })}>
          <SelectTrigger className="min-w-0 flex-1">
            <SelectValue placeholder={t('custom.chooseTopic')} />
          </SelectTrigger>
          <SelectContent>
            {(topics ?? []).map((topic) => (
              <SelectItem key={topic.id} value={topic.id}>
                <span dir="auto" className="font-mono">
                  {topic.path}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {value.kind === 'search' && (
        <Input
          dir="auto"
          className="min-w-0 flex-1 font-mono"
          value={value.query}
          placeholder={t('custom.searchPlaceholder')}
          onChange={(event) => onChange({ query: event.target.value })}
        />
      )}
    </div>
  )
}
