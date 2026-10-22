import { statsRangeDays } from '@keiko/commands'
import { addDays, daysBetween } from '@keiko/core'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery, useQueryOrNull } from '@/lib/read/useQuery'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { Pending } from '@/components/panel/Pending'
import { useStatsFilter } from '../filter/useStatsFilter'
import { Heatmap } from './Heatmap'

export function HistoryPanel() {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const { range: wanted, scope } = useStatsFilter()
  const read = useQueryOrNull('stats.heatmap.get', { range: wanted, scope }, [minute], true)
  const kept = useLastAnswer(read === undefined ? undefined : { heat: read, range: wanted })
  const study = useQuery('review.today.get', undefined, [minute], true)
  const heat = kept?.heat
  const today = study?.day
  let body = <Pending height={126} />
  if (heat && study && today && kept) {
    const days =
      statsRangeDays(kept.range, today) ??
      Math.max(365, daysBetween(heat[0]?.date ?? today, today) + 1)
    const durations = new Map(heat.map((day) => [day.date, day.durationMs]))
    body = (
      <Heatmap
        counts={new Map(heat.map((day) => [day.date, day.count]))}
        start={addDays(today, -(days - 1))}
        today={today}
        weekStart={study.weekStart}
        label={(day, count) => {
          const date = format.day(day, { day: 'numeric', month: 'short', year: 'numeric' })
          const reviews = t('stats.reviewsCount', { count })
          // At least a minute: a few quick answers don't read as none.
          const ms = durations.get(day) ?? 0
          return count
            ? `${date}: ${reviews} · ${format.duration(Math.max(ms, 60_000))}`
            : `${date}: ${reviews}`
        }}
      />
    )
  }
  return (
    <Panel as="section" pad="normal">
      <PanelTitle title={t('stats.history')} />
      {body}
    </Panel>
  )
}
