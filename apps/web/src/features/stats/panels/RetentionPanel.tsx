import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import { LineSeries } from '@/components/charts/LineSeries'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { useStatsFilter } from '../filter/useStatsFilter'

/** Retention by week, or by month over all time, against the goal. */
export function RetentionPanel() {
  const t = useT()
  const format = useFormat()
  const { range, scope, goal } = useStatsFilter()
  const wanted = range === 'all' ? 'month' : 'week'
  const read = useQueryOrNull(
    'stats.retention.get',
    { range, scope, bucket: wanted },
    [useMinute()],
    true,
  )
  const kept = useLastAnswer(read === undefined ? undefined : { trend: read, bucket: wanted })
  const trend = kept?.trend
  const bucket = kept?.bucket ?? wanted
  const values = (trend ?? []).map((point) => point.retention)
  const known = values.filter((v): v is number => v !== null)
  const min = Math.min(goal - 0.05, ...known.map((v) => Math.floor(v * 20) / 20))
  const max = Math.max(goal + 0.05, ...known.map((v) => Math.ceil(v * 20) / 20))
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={bucket === 'week' ? t('stats.retentionWeek') : t('stats.retentionMonth')}
        detail={t('stats.goalLine', { goal: format.percent(goal) })}
      />
      {known.length === 0 ? (
        <EmptyNote space="roomy">{t('stats.noRetention')}</EmptyNote>
      ) : (
        <LineSeries
          points={trend!.map((point, i) => {
            const day = format.day(
              point.start,
              bucket === 'month'
                ? { month: 'short', year: '2-digit' }
                : { day: 'numeric', month: 'short' },
            )
            return {
              label: day,
              value: values[i] ?? null,
              tooltip: `${day}: ${values[i] === null ? '–' : format.percent(values[i]!, 1)}`,
            }
          })}
          goal={goal}
          min={Math.max(0, min)}
          max={Math.min(1, max)}
        />
      )}
    </Panel>
  )
}
