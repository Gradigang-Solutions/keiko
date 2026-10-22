import { BarSeries } from '@/components/charts/BarSeries'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { DoneScreen } from './DoneScreen'

/** Nothing due: when the next card is, and the coming week. */
export function CaughtUp({ nextDueAt }: { nextDueAt: number | null }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const forecast = useQuery('review.forecast.get', { days: 8 })
  const days = forecast?.days.slice(1)
  const wait = nextDueAt === null ? null : nextDueAt - Date.now()
  return (
    <DoneScreen
      kind="caughtUp"
      label={t('review.allDecks')}
      onHome={() => run('nav.home.open')}
      head={{
        title: t('review.caughtUpTitle'),
        lead:
          wait !== null && wait > 0
            ? t('review.caughtUpNext', { wait: format.wait(wait) })
            : t('review.caughtUpNothing'),
      }}
    >
      {days && (
        <Panel as="section" pad="compact">
          <PanelTitle size="ui" title={t('review.comingUp')} />
          <BarSeries
            height={104}
            ticks="all"
            values
            minHeight={2}
            color="var(--muted)"
            colors={days.map((_day, i) => (i === 0 ? 'var(--color-brand)' : 'var(--muted)'))}
            points={days.map((day, i) => {
              const label =
                i === 0 ? t('review.tomorrowShort') : format.day(day.date, { weekday: 'short' })
              return {
                label,
                value: day.count,
                tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
              }
            })}
          />
        </Panel>
      )}
    </DoneScreen>
  )
}
