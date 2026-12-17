import { withQueryTerm } from '@keiko/core'
import { useBrowse } from '../../hooks/useBrowse'
import { AddFilter } from './AddFilter'
import { QueryField } from './QueryField'

export function PhoneSearchBar() {
  const { query, setQuery } = useBrowse()
  return (
    <div className="flex h-14 items-center gap-2">
      <div className="min-w-0 flex-1">
        <QueryField />
      </div>
      <AddFilter icon onAdd={(term) => setQuery(withQueryTerm(query, term))} />
    </div>
  )
}
