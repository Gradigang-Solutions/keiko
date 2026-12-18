import type { AdminAccount } from '@keiko/data'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { Avatar } from '@/features/account'
import { AdminCard } from '../AdminCard'
import { accountBytes } from '../accounts/accountBytes'

export function TopAccountsPanel({ top }: { top: readonly AdminAccount[] }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <AdminCard title={t('admin.largest')} description={t('admin.largestInfo')}>
      <div className="-mx-5 -mb-4.5">
        {top.map((account) => (
          <ItemRow
            key={account.userId}
            density="compact"
            icon={<Avatar name={account.name} image={account.image} />}
            title={account.name}
            meta={account.email ?? undefined}
            end={
              <span className="font-mono text-meta text-ink-3">
                {format.bytes(accountBytes(account))}
              </span>
            }
            onClick={() => run('nav.admin.open', { userId: account.userId })}
          />
        ))}
      </div>
    </AdminCard>
  )
}
