import { cn } from 'cn'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'

export interface Sorting<Key extends string> {
  by: Key
  descending: boolean
}

/**
 * The column a table is sorted by, and a toggle: clicking the column sorted by flips it, another
 * column sorts in its own first direction (`descending`: numbers largest first; names A to Z).
 * The query sorts the rows, a page at a time.
 */
export function useSorting<Key extends string>(
  descending: Record<Key, boolean>,
  initial: Sorting<NoInfer<Key>>,
) {
  const [sort, setSort] = useState(initial)
  const toggle = (by: Key) =>
    setSort((current) =>
      current.by === by
        ? { by, descending: !current.descending }
        : { by, descending: descending[by] },
    )
  return { sort, toggle }
}

export function SortHeader<Key extends string>({
  label,
  by,
  sort,
  onSort,
  className,
}: {
  label: string
  by: Key
  sort: Sorting<Key>
  onSort: (by: Key) => void
  className?: string
}) {
  const active = sort.by === by
  return (
    <th
      className={cn('py-2 font-medium', className)}
      aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
    >
      <button
        type="button"
        className={cn('inline-flex items-center gap-1 hover:text-ink-2', active && 'text-ink-2')}
        onClick={() => onSort(by)}
      >
        {label}
        {active &&
          (sort.descending ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
      </button>
    </th>
  )
}
