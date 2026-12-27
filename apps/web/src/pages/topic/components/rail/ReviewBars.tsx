import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'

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
        points={days.map((day, i) => {
          const label = format.day(day.key, { day: 'numeric', month: 'short' })
          return {
            label,
            value: day.count,
            fill: i >= 23 ? 'var(--color-brand)' : 'var(--color-line)',
            tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
          }
        })}
      />
    </Panel>
  )
}
