import { cn } from 'cn'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'

/** A table column's value for a row, and the direction it sorts first. */
export interface SortColumn<Row> {
  value: (row: Row) => number | string | null
  /** Numbers read largest first on a first click; names alphabetically. */
  descending?: boolean
}

export interface Sorting<Key extends string> {
  by: Key
  descending: boolean
}

/**
 * The rows sorted by the chosen column, and a toggle: clicking the column sorted by flips it,
 * another column sorts in its own first direction. Rows with no value (a null retention) stay
 * last whichever way.
 */
export function useSorted<Row, Key extends string>(
  rows: readonly Row[],
  columns: Record<Key, SortColumn<Row>>,
  initial: Sorting<NoInfer<Key>>,
) {
  const [sort, setSort] = useState(initial)
  const { value } = columns[sort.by]
  const sorted = rows.toSorted((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    const order =
      typeof x === 'string' || typeof y === 'string' ? String(x).localeCompare(String(y)) : x - y
    return sort.descending ? -order : order
  })
  const toggle = (by: Key) =>
    setSort((current) =>
      current.by === by
        ? { by, descending: !current.descending }
        : { by, descending: Boolean(columns[by].descending) },
    )
  return { sorted, sort, toggle }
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
