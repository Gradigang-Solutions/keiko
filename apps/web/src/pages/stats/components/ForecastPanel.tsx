import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { Pending } from '@/shared/ui/panel/Pending'
import { useStatsFilter } from '@/features/stats'
import { useForecast } from '@/features/stats'

export function ForecastPanel({ days }: { days: 14 | 30 }) {
  const t = useT()
  const format = useFormat()
  const { scope } = useStatsFilter()
  const forecast = useForecast(scope, days)
  // A topic has no queue.
  const queue = useQueryOrNull(
    'review.queue.get',
    scope.topicId ? null : { scope: scope.deckId ? { deckId: scope.deckId } : {} },
    [useMinute()],
    true,
  )
  const due = forecast ? format.number(forecast.today) : ''
  return (
    <Panel as="section" pad="normal">
      {days === 14 ? (
        <PanelTitle title={t('stats.forecast')} detail={t('stats.next14')} />
      ) : (
        <PanelTitle
          title={t('stats.forecast30')}
          detail={
            forecast &&
            t('stats.forecastTotal', {
              total: format.number(forecast.totals.total),
              perDay: format.number(forecast.totals.perDay),
            })
          }
        />
      )}
      {forecast ? (
        <div className="flex flex-col gap-2">
          <p className="text-ui text-ink-3">
            {forecast.today === 0
              ? t('stats.nothingToday')
              : `${t('stats.today')}: ${
                  queue
                    ? t('stats.forecastToday', { due, queue: format.number(queue.total) })
                    : t('stats.forecastDue', { due })
                }`}
          </p>
          <BarSeries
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
      ) : (
        <Pending height={164} />
      )}
    </Panel>
  )
}
