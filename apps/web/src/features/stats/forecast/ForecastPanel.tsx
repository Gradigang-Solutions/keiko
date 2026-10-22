import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import { BarSeries } from '@/components/charts/BarSeries'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { Pending } from '@/components/panel/Pending'
import { useStatsFilter } from '../filter/useStatsFilter'
import { useForecast } from './useForecast'

/** The reviews due ahead; today's backlog is a line above the chart, so it doesn't set the scale. */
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
