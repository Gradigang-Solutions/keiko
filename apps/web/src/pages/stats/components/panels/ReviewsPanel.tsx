import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useStatsFilter } from '@/features/stats'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from './StatsPanel'
import { TrendChart } from './TrendChart'

export function ReviewsPanel() {
  const t = useT()
  const format = useFormat()
  const { card } = useStatsCard()
  const { range, scope } = useStatsFilter()
  const bucket = card.bucket ?? 'week'
  const trend = useLastAnswer(
    useQueryOrNull(
      'stats.retention.get',
      { range, scope, bucket, filled: true },
      [useMinute()],
      true,
    ),
  )
  const total = (trend ?? []).reduce((sum, point) => sum + point.reviews, 0)
  return (
    <StatsPanel
      title={t(`stats.reviewsBy.${bucket}`)}
      detail={trend && t('stats.reviewsCount', { count: total })}
    >
      <TrendChart
        chart={card.chart}
        color="var(--color-brand)"
        points={(trend ?? []).map((point) => {
          const label = format.day(
            point.start,
            bucket === 'month'
              ? { month: 'short', year: '2-digit' }
              : { day: 'numeric', month: 'short' },
          )
          return {
            label,
            value: point.reviews,
            tooltip: `${label}: ${t('stats.reviewsCount', { count: point.reviews })}`,
          }
        })}
      />
    </StatsPanel>
  )
}
