import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useForecast, useStatsFilter } from '@/features/stats'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from './StatsPanel'
import { TrendChart } from './TrendChart'

export function ForecastPanel() {
  const t = useT()
  const format = useFormat()
  const { card } = useStatsCard()
  const { scope } = useStatsFilter()
  const days = card.days ?? 30
  const forecast = useForecast(scope, days)
  const queue = useQueryOrNull(
    'review.queue.get',
    scope.topicId ? null : { scope: scope.deckId ? { deckId: scope.deckId } : {} },
    [useMinute()],
    true,
  )
  const due = forecast ? format.number(forecast.today) : ''
  const today = queue
    ? t('stats.forecastToday', { due, queue: format.number(queue.total) })
    : t('stats.forecastDue', { due })
  return (
    <StatsPanel
      title={t('stats.forecastDays', { days })}
      detail={
        forecast &&
        t('stats.forecastTotal', {
          total: format.number(forecast.totals.total),
          perDay: format.number(forecast.totals.perDay),
        })
      }
    >
      {forecast && (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <p className="truncate text-ui text-ink-3">
            {forecast.today === 0 ? t('stats.nothingToday') : `${t('stats.today')}: ${today}`}
          </p>
          <TrendChart
            chart={card.chart}
            color="var(--muted)"
            points={forecast.ahead.map((day) => {
              const date = format.day(day.date, { day: 'numeric', month: 'short' })
              return {
                label: date,
                value: day.count,
                tooltip: `${date}: ${t('stats.reviewsCount', { count: day.count })}`,
              }
            })}
          />
        </div>
      )}
    </StatsPanel>
  )
}
