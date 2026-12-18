import type { AdminAccountDetail } from '@keiko/data'
import { LegendItem } from '@/shared/ui/figures/LegendItem'
import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { StackedMeter } from '@/shared/ui/figures/StackedMeter'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { AdminCard } from '../AdminCard'

export function AccountFigures({ account }: { account: AdminAccountDetail }) {
  const t = useT()
  const format = useFormat()
  const now = useMinute() * 60_000
  const parts = [
    { key: 'library', label: t('admin.library'), value: account.libraryBytes, swatch: 'bg-brand' },
    { key: 'files', label: t('admin.files'), value: account.fileBytes ?? 0, swatch: 'bg-green' },
    { key: 'cache', label: t('admin.mcpCache'), value: account.mcpBytes, swatch: 'bg-ink-4' },
  ]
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
        detail={
          account.limit === null
            ? format.bytes(account.usedBytes)
            : t('admin.usedOfLimit', {
                used: format.bytes(account.usedBytes),
                limit: format.bytes(account.limit),
              })
        }
      >
        <StackedMeter
          segments={parts.map(({ key, value, swatch }) => ({ key, value, className: swatch }))}
        />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-3">
          {parts.map((part) => (
            <LegendItem
              key={part.key}
              swatch={part.swatch}
              label={part.label}
              value={
                part.key === 'files' && account.fileBytes === null ? '–' : format.bytes(part.value)
              }
            />
          ))}
        </div>
      </AdminCard>
    </>
  )
}
