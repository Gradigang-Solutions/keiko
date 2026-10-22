import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'
import { BigNumber } from '@/components/figures/BigNumber'
import { Panel } from '@/components/panel/Panel'
import { Pending } from '@/components/panel/Pending'
import { Sparkline } from './Sparkline'

/** The least span that fills the height, so a drift of a few tenths stays flat. */
const SPARK_SPAN = 0.05

/** Home's retention: the recent figure, its change, and its trend on wide screens. */
export function RecentRetention() {
  const t = useT()
  const format = useFormat()
  const recent = useQuery('stats.retention.recent.get', undefined, [useMinute()], true)
  if (!recent) return <Pending height={84} framed />
  const { current, previous } = recent
  const change = current !== null && previous !== null ? (current - previous) * 100 : null
  const rolling = recent.trend.map(({ day, retention: value }) => {
    const label = format.day(day, { day: 'numeric', month: 'short' })
    return { label, value, tooltip: `${label}: ${value === null ? '–' : format.percent(value, 1)}` }
  })
  return (
    <Panel pad="normal" className="flex-row items-center">
      <div className="flex flex-1 flex-col gap-1">
        <div className="text-ui font-medium text-ink-3">{t('home.retention')}</div>
        <BigNumber
          size="figure"
          value={current === null ? '-' : format.percent(current, 1)}
          unit={
            change !== null && (
              <span
                title={t('home.retentionChange')}
                className={cn('font-mono text-meta', change < 0 ? 'text-red' : 'text-green')}
              >
                {change >= 0 ? '+' : '−'}
                {format.number(Math.round(Math.abs(change) * 10) / 10)}
              </span>
            )
          }
        />
      </div>
      {rolling.filter((point) => point.value !== null).length > 1 && (
        <span className="hidden sm:block">
          <Sparkline points={rolling} minSpan={SPARK_SPAN} width={140} height={32} />
        </span>
      )}
    </Panel>
  )
}
