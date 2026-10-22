import { withoutQueryTerm, withQueryTerm } from '@keiko/core'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useBrowse } from '../state/useBrowse'
import { AddFilter } from './AddFilter'
import { type Filter, filtersOf } from './filters'

/** A pill per filter in the query, Add filter, the count or the query's error, then `end`. */
export function FilterBar({ end }: { end?: ReactNode }) {
  const t = useT()
  const { query, setQuery, results } = useBrowse()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {filtersOf(query).map((term) => (
        <Pill
          key={term.start}
          term={term}
          onRemove={() => setQuery(withoutQueryTerm(query, term.text))}
        />
      ))}
      <AddFilter onAdd={(term) => setQuery(withQueryTerm(query, term))} />
      <span className="ms-auto text-ui text-ink-4">
        {results?.error ? (
          <span className="text-red">{results.error}</span>
        ) : (
          results && t('browse.count', { count: results.total })
        )}
      </span>
      {end}
    </div>
  )
}

function Pill({ term, onRemove }: { term: Filter; onRemove: () => void }) {
  const t = useT()
  const { negated } = term
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface ps-2 pe-1 text-ui">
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
