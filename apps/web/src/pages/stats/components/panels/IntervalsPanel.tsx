import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useStatsFilter } from '@/features/stats'
import { StatsPanel } from './StatsPanel'

export function IntervalsPanel() {
  const t = useT()
  const format = useFormat()
  const { scope } = useStatsFilter()
  const intervals = useLastAnswer(
    useQueryOrNull('stats.intervals.get', { scope }, [useMinute()], true),
  )
  const median = intervals?.medianDays
  return (
    <StatsPanel
      title={t('stats.kind.intervals')}
      detail={median != null && t('stats.median', { interval: format.interval(median) })}
    >
      {intervals?.cards === 0 ? (
        <EmptyNote>{t('stats.noIntervals')}</EmptyNote>
      ) : (
        <BarSeries
          height="fill"
          color="var(--color-green)"
          points={(intervals?.groups ?? []).map(({ fromDays, toDays, cards }) => {
            const label =
              toDays === null ? `≥ ${format.interval(fromDays)}` : `< ${format.interval(toDays)}`
            return {
              label,
              value: cards,
              tooltip: `${label}: ${t('browse.count', { count: cards })}`,
            }
          })}
        />
      )}
    </StatsPanel>
  )
}
