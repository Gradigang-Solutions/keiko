import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import { BarSeries } from '@/components/charts/BarSeries'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { Pending } from '@/components/panel/Pending'
import { useStatsFilter } from '../filter/useStatsFilter'

/** Minutes studied over the last 14 days. */
export function TimePanel() {
  const t = useT()
  const format = useFormat()
  const { scope } = useStatsFilter()
  const read = useLastAnswer(
    useQueryOrNull('stats.time.get', { days: 14, scope }, [useMinute()], true),
  )
  const time = read?.days
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={t('stats.time14')}
        detail={t('stats.average', { minutes: read?.averageMinutes ?? 0 })}
      />
      {time ? (
        <div className="flex flex-col gap-2">
          <BarSeries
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
        </div>
      ) : (
        <Pending height={140} />
      )}
    </Panel>
  )
}
