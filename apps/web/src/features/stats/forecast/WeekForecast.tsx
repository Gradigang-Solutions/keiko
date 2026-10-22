import { useFormat } from '@/lib/i18n/useFormat'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { TextLink } from '@/components/buttons/TextLink'
import { BarSeries } from '@/components/charts/BarSeries'
import { useForecast } from './useForecast'

/** The next seven days on Home's Due today panel, with a link to the full forecast. */
export function WeekForecast() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const forecast = useForecast({}, 7)
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="text-ui font-medium text-ink-3">{t('home.next7Days')}</div>
        <TextLink onClick={() => run('nav.stats.open')}>{t('home.forecast')}</TextLink>
      </div>
      <BarSeries
        height={120}
        ticks="all"
        values
        minHeight={2}
        color="var(--muted)"
        points={(forecast?.ahead ?? []).map((day) => {
          const label = format.day(day.date, { weekday: 'short' })
          return {
            label,
            value: day.count,
            tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
          }
        })}
      />
    </>
  )
}
