import type { MessageKey } from '@keiko/i18n'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { DataTable } from '@/components/table/DataTable'
import { TableHead } from '@/components/table/TableHead'
import { useT } from '@/lib/i18n/useT'
import { LogGroupRow } from './LogGroupRow'
import type { LogGroup } from './logFormat'

const columns: { label: MessageKey; className: string }[] = [
  { label: 'settings.logTime', className: 'px-4 text-start' },
  { label: 'settings.logFeature', className: 'px-2 text-start max-2xl:hidden' },
  { label: 'settings.logContext', className: 'px-2 text-start' },
  { label: 'settings.logModel', className: 'px-2 text-start' },
  { label: 'settings.logIn', className: 'px-2 text-end' },
  { label: 'settings.logCacheRead', className: 'px-2 text-end' },
  { label: 'settings.logCacheWritten', className: 'px-2 text-end' },
  { label: 'settings.logCacheHit', className: 'px-2 text-end' },
  { label: 'settings.logOut', className: 'px-2 text-end' },
  { label: 'settings.logCost', className: 'px-4 text-end' },
]

/** The log's groups of requests, each opened in place; open ones stay open across pages. */
export function LogTable({ groups }: { groups: readonly LogGroup[] | undefined }) {
  const t = useT()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return (
    <DataTable>
      <TableHead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.label}
              className={cn('whitespace-nowrap py-2 font-medium', column.className)}
            >
              {t(column.label)}
            </th>
          ))}
        </tr>
      </TableHead>
      {groups?.map((group) => (
        <LogGroupRow
          key={group.key}
          group={group}
          open={open.has(group.key)}
          onToggle={() => toggle(group.key)}
        />
      ))}
    </DataTable>
  )
}
