import {
  cardStatuses,
  queryTerm,
  searchStatus,
  topLevelTerms,
  withoutQueryTerm,
  type CardStatus,
  type TopLevelTerm,
} from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Plus, X } from 'lucide-react'
import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { useDeckOptions } from '@/components/DeckSelect'

type Filter = TopLevelTerm &
  (
    | { field: 'tag' | 'deck' | 'note' | 'cid' | 'proposal'; status?: undefined }
    | { field: 'is'; status: CardStatus }
  )

export function filtersOf(query: string): Filter[] {
  return topLevelTerms(query).flatMap((term): Filter[] => {
    const { key } = term
    if (key === 'tag' || key === 'deck' || key === 'note' || key === 'cid' || key === 'proposal') {
      return [{ ...term, field: key }]
    }
    // A status still being typed (`is:su`) isn't a filter yet.
    const status = key === 'is' ? searchStatus(term.value) : null
    return status ? [{ ...term, field: 'is', status }] : []
  })
}

export function Pill({ term, onRemove }: { term: Filter; onRemove: () => void }) {
  const t = useT()
  const { negated } = term
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface ps-2 pe-1 text-[12.5px]">
      <span className="text-ink-4">
        {negated && `${t('browse.not')} `}
        {t(`browse.field.${term.field}`)}
      </span>
      <span dir="auto" className="font-mono text-ink-1">
        {term.status
          ? t(`browse.status.${term.status}`)
          : term.field === 'cid'
            ? t('browse.cidCount', { count: term.value.split(',').filter(Boolean).length })
            : term.field === 'proposal'
              ? t(term.value.includes('/') ? 'browse.proposalItem' : 'browse.proposalWhole')
              : term.value}
      </span>
      <button
        type="button"
        aria-label={t('browse.removeFilter', { filter: term.text })}
        className="rounded-sm p-0.5 text-ink-4 hover:text-ink-1"
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </span>
  )
}

export function AddFilter({ onAdd }: { onAdd: (term: string) => void }) {
  const t = useT()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  const noteTypes = useQuery('noteType.list', undefined)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed border-line px-2 text-[12.5px] text-ink-3 hover:bg-pane"
        >
          <Plus className="size-3.5" />
          {t('browse.addFilter')}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.deck')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(decks ?? []).map((deck) => (
              <DropdownMenuItem key={deck.id} onSelect={() => onAdd(queryTerm('deck', deck.path))}>
                <span dir="auto">{deck.path}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.tag')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(topics ?? []).map((topic) => (
              <DropdownMenuItem key={topic.id} onSelect={() => onAdd(queryTerm('tag', topic.path))}>
                <span dir="auto" className="font-mono text-[12.5px]">
                  {topic.path}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.note')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(noteTypes ?? []).map((type) => (
              <DropdownMenuItem key={type.id} onSelect={() => onAdd(queryTerm('note', type.name))}>
                <span dir="auto">{type.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.is')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {cardStatuses.map((status) => (
              <DropdownMenuItem key={status} onSelect={() => onAdd(queryTerm('is', status))}>
                {t(`browse.status.${status}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function NoResults({
  query,
  terms,
  onSet,
}: {
  query: string
  terms: { text: string }[]
  onSet: (query: string) => void
}) {
  const t = useT()
  const run = useRun()
  const last = terms.at(-1)
  const without = useQuery(
    'card.count',
    last ? { query: withoutQueryTerm(query, last.text) } : null,
  )
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">
        {query.trim() ? t('browse.noMatch') : t('browse.noCards')}
      </p>
      {last && without !== undefined && without > 0 && (
        <p className="text-[13.5px] text-ink-3">
          {t('browse.withoutFilter', { count: without, filter: last.text })}
        </p>
      )}
      <div className="flex gap-2">
        {query.trim() ? (
          <>
            <Button variant="outline" onClick={() => onSet('')}>
              {t('browse.clearFilters')}
            </Button>
            {last && (
              <Button variant="outline" onClick={() => onSet(withoutQueryTerm(query, last.text))}>
                {t('browse.removeFilter', { filter: last.text })}
              </Button>
            )}
          </>
        ) : (
          <Button onClick={() => run('ui.newCard.open')}>{t('shell.newCard')}</Button>
        )}
      </div>
    </div>
  )
}
