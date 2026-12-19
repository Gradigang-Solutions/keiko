import type { AdminAccount } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { Meter } from '@/shared/ui/figures/Meter'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { AdminCard } from '../AdminCard'

export function TopAccountsPanel({
  top,
  stored,
}: {
  top: readonly AdminAccount[]
  stored: number
}) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const largest = Math.max(1, ...top.map((account) => account.usedBytes))
  return (
    <AdminCard
      title={t('admin.topAccounts')}
      description={t('admin.topAccountsInfo')}
      body="flush"
      end={
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-meta"
          onClick={() => run('nav.admin.open', { tab: 'accounts' })}
        >
          {t('admin.all')}
        </Button>
      }
    >
      {top.map((account) => {
        const bytes = account.usedBytes
        return (
          <ItemRow
            key={account.userId}
            density="compact"
            title={account.name}
            end={
              <span className="flex items-center gap-3 font-mono text-meta">
                <Meter value={bytes / largest} fill="bg-brand" className="w-24 sm:w-40" />
                <span className="w-16 text-end text-ink-1">{format.bytes(bytes)}</span>
                <span className="w-12 text-end text-ink-4">
                  {format.percent(stored > 0 ? bytes / stored : 0, 1)}
                </span>
              </span>
            }
            onClick={() => run('nav.admin.open', { userId: account.userId })}
          />
        )
      })}
    </AdminCard>
  )
}
