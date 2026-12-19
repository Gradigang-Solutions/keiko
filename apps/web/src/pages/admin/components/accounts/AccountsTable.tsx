import { useDeferredValue, useState } from 'react'
import { Pill } from '@/shared/ui/controls/Pill'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { DataTable } from '@/shared/ui/table/DataTable'
import { NumberCell } from '@/shared/ui/table/NumberCell'
import { TableHead } from '@/shared/ui/table/TableHead'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { Avatar } from '@/features/account'

export function AccountsTable({ refresh }: { refresh: number }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const now = useMinute() * 60_000
  const [search, setSearch] = useState('')
  const wanted = useDeferredValue(search.trim())
  const { data: accounts, failed } = useServiceQuery(
    'admin.account.list',
    wanted ? { search: wanted } : undefined,
    [refresh],
  )
  return (
    <div className="flex flex-col gap-3">
      <FilterField
        value={search}
        onChange={setSearch}
        label={t('admin.searchAccounts')}
        placeholder={t('admin.searchAccounts')}
      />
      {failed && <EmptyNote>{t('admin.unreachable')}</EmptyNote>}
      <DataTable minWidth={640}>
        <TableHead>
          <tr>
            <th className="px-5 py-2.5 text-start font-medium">{t('admin.col.account')}</th>
            <th className="px-3 py-2.5 text-end font-medium">{t('admin.col.storage')}</th>
            <th className="px-3 py-2.5 text-end font-medium">{t('admin.col.devices')}</th>
            <th className="px-3 py-2.5 text-end font-medium">{t('admin.col.lastSync')}</th>
            <th className="px-5 py-2.5 text-end font-medium">{t('admin.col.created')}</th>
          </tr>
        </TableHead>
        <tbody>
          {(accounts ?? []).map((account) => (
            <ListRow
              as="tr"
              key={account.userId}
              onClick={() => run('nav.admin.open', { userId: account.userId })}
            >
              <td className="px-5 py-2.5">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar name={account.name} image={account.image} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2">
                      <span dir="auto" className="truncate font-medium">
                        {account.name}
                      </span>
                      {account.admin && <Pill tone="brand">{t('admin.adminRole')}</Pill>}
                    </span>
                    <span className="truncate text-meta text-ink-4">{account.email}</span>
                  </span>
                </span>
              </td>
              <NumberCell nowrap warn={account.limit !== null && account.usedBytes > account.limit}>
                {format.bytes(account.usedBytes)}
              </NumberCell>
              <NumberCell>{format.number(account.deviceCount)}</NumberCell>
              <NumberCell nowrap>
                {account.lastSyncAt === null ? '–' : format.ago(account.lastSyncAt, now)}
              </NumberCell>
              <NumberCell edge nowrap>
                {format.date(account.createdAt, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </NumberCell>
            </ListRow>
          ))}
        </tbody>
      </DataTable>
    </div>
  )
}
