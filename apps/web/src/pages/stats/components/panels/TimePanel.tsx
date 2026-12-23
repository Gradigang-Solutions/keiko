import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { Pending } from '@/shared/ui/panel/Pending'
import { useStatsFilter } from '@/features/stats'
import { useStatsCard } from '../../hooks/useStatsCard'
import { StatsPanel } from './StatsPanel'
import { TrendChart } from './TrendChart'

export function TimePanel() {
  const t = useT()
  const format = useFormat()
  const { card } = useStatsCard()
  const { scope } = useStatsFilter()
  const days = card.days ?? 14
  const read = useLastAnswer(useQueryOrNull('stats.time.get', { days, scope }, [useMinute()], true))
  const time = read?.days
  return (
    <StatsPanel
      title={t('stats.timeDays', { days })}
      detail={t('stats.average', { minutes: read?.averageMinutes ?? 0 })}
    >
      {time ? (
        <TrendChart
          chart={card.chart}
          color="var(--color-brand)"
          points={time.map((day, i) => {
            const date =
              i === time.length - 1
                ? t('stats.today')
                : format.day(day.date, { day: 'numeric', month: 'short' })
            return {
              label: date,
              value: day.minutes,
              tooltip: `${date}: ${format.duration(day.minutes * 60_000)}`,
            }
          })}
        />
      ) : (
        <Pending height={140} />
      )}
    </StatsPanel>
  )
}
