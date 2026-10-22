import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { BarSeries } from '@/components/charts/BarSeries'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'

/** Reviews of the topic each day over the last 30, the last week in the brand colour. */
export function ReviewBars({ topicId }: { topicId: string }) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const heat = useQueryOrNull(
    'stats.heatmap.get',
    { range: '1m', scope: { topicId }, filled: true },
    [minute],
  )
  if (!heat) return null
  const days = heat.map((day) => ({ key: day.date, count: day.count }))
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.reviews')} count={t('topic.last30')} size="body" />
      <BarSeries
        height={64}
        ticks="none"
        minHeight={2}
        color="var(--color-line)"
        colors={days.map((_day, i) => (i >= 23 ? 'var(--color-brand)' : 'var(--color-line)'))}
        points={days.map((day) => {
          const label = format.day(day.key, { day: 'numeric', month: 'short' })
          return {
            label,
            value: day.count,
            tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
          }
        })}
      />
    </Panel>
  )
}
