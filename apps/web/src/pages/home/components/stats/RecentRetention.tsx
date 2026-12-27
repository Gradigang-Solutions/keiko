import { cn } from '@keiko/ui-web/lib/utils'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { usePhone } from '@/shared/hooks/usePhone'
import { metaLine } from '@/shared/lib/metaLine'
import { BigNumber } from '../BigNumber'
import { Panel } from '@/shared/ui/panel/Panel'
import { Pending } from '@/shared/ui/panel/Pending'
import { Sparkline } from './Sparkline'

/** The least span that fills the height, so a drift of a few tenths stays flat. */
const SPARK_SPAN = 0.05

export function RecentRetention() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const phone = usePhone()
  const recent = useQuery('stats.retention.recent.get', undefined, [useMinute()], true)
  if (!recent) return <Pending height={84} framed />
  const rolling = recent.trend.map(({ day, retention: value }) => {
    const label = format.day(day, { day: 'numeric', month: 'short' })
    return { label, value, tooltip: `${label}: ${value === null ? '–' : format.percent(value, 1)}` }
  })
  const hasTrend = rolling.filter((point) => point.value !== null).length > 1
  const figure = <RetentionFigure current={recent.current} previous={recent.previous} />
  if (phone) {
    return (
      <Panel as="button" pad="normal" onClick={() => run('nav.stats.open')}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 truncate text-ui font-medium text-ink-3">
            {t('home.retention')}
          </div>
          <div className="shrink-0 text-meta text-ink-4">{t('home.retentionPeriod')}</div>
        </div>
        {figure}
        {hasTrend ? (
          <Sparkline points={rolling} minSpan={SPARK_SPAN} height={40} />
        ) : (
          <TrendSkeleton className="h-10 w-full" />
        )}
      </Panel>
    )
  }
  return (
    <Panel
      as="button"
      pad="normal"
      onClick={() => run('nav.stats.open')}
      className="flex-row items-center"
    >
      <div className="flex flex-1 flex-col gap-1">
        <div className="text-ui font-medium text-ink-3">
          {metaLine([t('home.retention'), t('home.retentionPeriod')])}
        </div>
        {figure}
      </div>
      {hasTrend ? (
        <Sparkline points={rolling} minSpan={SPARK_SPAN} width={140} height={32} />
      ) : (
        <TrendSkeleton className="h-8 w-35 shrink-0" />
      )}
    </Panel>
  )
}

function RetentionFigure({
  current,
  previous,
}: {
  current: number | null
  previous: number | null
}) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const size = phone ? 'page' : 'figure'
  const digits = phone ? 0 : 1
  if (current === null)
    return (
      <BigNumber
        size={size}
        value={
          <span className="text-ui font-normal tracking-normal text-ink-4">
            {t('home.retentionEmpty')}
          </span>
        }
      />
    )
  const change = previous === null ? null : Number(((current - previous) * 100).toFixed(digits))
  return (
    <BigNumber
      size={size}
      value={format.percent(current, digits)}
      unit={
        change !== null && (
          <span
            title={t('home.retentionChange')}
            className={cn('font-mono text-meta', change < 0 ? 'text-red' : 'text-green')}
          >
            {change >= 0 ? '+' : '−'}
            {format.number(Math.abs(change))}
          </span>
        )
      }
    />
  )
}

function TrendSkeleton({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 140 40"
      preserveAspectRatio="none"
      className={cn('fill-none stroke-sidebar', className)}
    >
      <path
        d="M3 28 C 20 28, 26 14, 44 16 S 72 30, 90 24 S 118 8, 137 12"
        strokeWidth={5}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
