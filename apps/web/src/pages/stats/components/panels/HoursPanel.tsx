import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { useStatsFilter } from '@/features/stats'
import { StatsPanel } from './StatsPanel'

export function HoursPanel() {
  const t = useT()
  const format = useFormat()
  const { range, scope } = useStatsFilter()
  const hours = useLastAnswer(
    useQueryOrNull('stats.hours.get', { range, scope }, [useMinute()], true),
  )
  return (
    <StatsPanel title={t('stats.kind.hours')}>
      <BarSeries
        height="fill"
        color="var(--color-brand)"
        points={(hours ?? []).map(({ hour, reviews, retention }) => {
          const label = format.date(new Date(2024, 0, 1, hour).getTime(), { hour: 'numeric' })
          const count = t('stats.reviewsCount', { count: reviews })
          return {
            label,
            value: reviews,
            tooltip:
              retention === null
                ? `${label}: ${count}`
                : `${label}: ${count} · ${t('stats.retention')} ${format.percent(retention)}`,
          }
        })}
      />
    </StatsPanel>
  )
}
