import type { AdminAccountDetail } from '@keiko/data'
import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { StorageBar } from '@/shared/ui/figures/StorageBar'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { AdminCard } from '../AdminCard'

export function AccountFigures({ account }: { account: AdminAccountDetail }) {
  const t = useT()
  const format = useFormat()
  const now = useMinute() * 60_000
  const count = (value: number | undefined) => (value === undefined ? '–' : format.number(value))
  return (
    <>
      <MetricStrip>
        <Metric label={t('admin.cards')} value={count(account.library?.cards)} />
        <Metric label={t('admin.reviews')} value={count(account.library?.reviews)} />
        <Metric
          label={t('admin.lastSync')}
          value={account.lastSyncAt === null ? '–' : format.ago(account.lastSyncAt, now)}
        />
        <Metric
          label={t('admin.created')}
          value={format.date(account.createdAt, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        />
      </MetricStrip>
      <AdminCard
        title={t('admin.storage')}
        description={t('admin.accountStorageInfo')}
        end={
          <span className="font-mono text-meta text-ink-4">
            {account.limit === null
              ? format.bytes(account.usedBytes)
              : t('admin.usedOfLimit', {
                  used: format.bytes(account.usedBytes),
                  limit: format.bytes(account.limit),
                })}
          </span>
        }
      >
        <StorageBar use={account} />
      </AdminCard>
    </>
  )
}
