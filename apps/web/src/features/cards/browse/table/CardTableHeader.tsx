import { type BrowseColumn, sortsDescending } from '@keiko/commands'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { saveView } from '@/lib/screen/views'
import { ColumnHead } from '@/components/table/ColumnHead'
import { useBrowse } from '../state/useBrowse'
import { orderOf } from './columns'

/** Select all, and a sort button per column. */
export function CardTableHeader({
  columns,
  template,
}: {
  columns: readonly BrowseColumn[]
  template: string
}) {
  const t = useT()
  const run = useRun()
  const { selected, results, sort } = useBrowse()
  const total = results?.total ?? 0
  return (
    <ColumnHead role="row" columns={template}>
      <Checkbox
        aria-label={t('browse.selectAll')}
        checked={selected.size === 0 ? false : selected.size >= total ? true : 'indeterminate'}
        onCheckedChange={() =>
          selected.size > 0 ? run('ui.browse.selection.clear') : run('ui.browse.selection.all')
        }
      />
      {columns.map((column) => {
        const order = orderOf[column]
        const sorted = order && sort.by === order
        return (
          <button
            key={column}
            type="button"
            disabled={!order}
            className="flex items-center gap-1 text-start disabled:cursor-default"
            onClick={() =>
              order &&
              saveView('browse.sort', {
                by: order,
                descending: sort.by === order ? !sortsDescending(sort) : false,
              })
            }
          >
            {t(`browse.column.${column}`)}
            {sorted &&
              (sortsDescending(sort) ? (
                <ChevronDown className="size-3" />
              ) : (
                <ChevronUp className="size-3" />
              ))}
          </button>
        )
      })}
    </ColumnHead>
  )
}
