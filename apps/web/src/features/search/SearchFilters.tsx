import { searchFilters, type SearchFilter } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import type { Results } from './rows/row'

/** The kinds to show, each with how many were found. */
export function SearchFilters({
  filter,
  onFilter,
  results,
  phone,
}: {
  filter: SearchFilter
  onFilter: (filter: SearchFilter) => void
  results: Results | undefined
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const counts = countsOf(results?.totals)
  return (
    <div className={cn('flex shrink-0 gap-1.5 px-4 py-2.5', !phone && 'border-b border-line-soft')}>
      {searchFilters.map((f) => (
        <button
          key={f}
          type="button"
          aria-pressed={filter === f}
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-ui text-ink-3',
            filter === f ? 'bg-pane font-medium text-ink-1' : 'hover:bg-pane/60',
            phone && filter === f && 'bg-brand text-on-brand',
          )}
          onClick={() => onFilter(f)}
        >
          {t(`search.filter.${f}`)}
          {counts[f] !== undefined && (
            <span className="font-mono text-micro opacity-70">{format.number(counts[f])}</span>
          )}
        </button>
      ))}
    </div>
  )
}

function countsOf(totals: Results['totals'] | undefined): Record<SearchFilter, number | undefined> {
  if (!totals) return { all: undefined, cards: undefined, topics: undefined, decks: undefined }
  return {
    all: totals.cards + totals.topics + totals.decks + totals.material,
    cards: totals.cards,
    topics: totals.topics + totals.material,
    decks: totals.decks,
  }
}
