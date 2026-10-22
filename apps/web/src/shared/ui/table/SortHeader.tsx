import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Sorting } from '@/shared/hooks/useSorting'

export const sortHeaders =
  <Key extends string>(sort: Sorting<Key>, onSort: (by: Key) => void) =>
  (by: Key, label: string, className: string) => (
    <SortHeader label={label} by={by} sort={sort} onSort={onSort} className={className} />
  )

function SortHeader<Key extends string>({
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
