import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { AdminCard } from '../AdminCard'

const WEEK = 7 * 86_400_000

export function NewAccountsPanel({ weeks }: { weeks: readonly number[] }) {
  const t = useT()
  const format = useFormat()
  const now = useMinute() * 60_000
  return (
    <AdminCard
      title={t('admin.newAccounts')}
      description={t('admin.newAccountsInfo')}
      end={
        <span className="font-mono text-meta text-ink-4">
          {t('admin.weeks', { count: weeks.length })}
        </span>
      }
    >
      <BarSeries
        color="var(--color-brand)"
        height={120}
        points={weeks.map((count, i) => {
          const label =
            i === weeks.length - 1
              ? t('admin.thisWeek')
              : format.date(now - (weeks.length - 1 - i) * WEEK, { day: 'numeric', month: 'short' })
          return { label, value: count, tooltip: `${label}: ${format.number(count)}` }
        })}
      />
    </AdminCard>
  )
}
