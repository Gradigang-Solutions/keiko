import type { ChatIntent } from '@keiko/commands'
import type { ReactNode } from 'react'
import { BarSeries, LineSeries } from '@/components/Series'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQueryOrNull } from '@/lib/read'

/** A chart in a chat (09 §5): a titled box, small, beside what the message carried. */
function ChartBox({
  title,
  detail,
  children,
}: {
  title: string
  detail?: string
  children: ReactNode
}) {
  return (
    <div className="flex w-[420px] max-w-[85%] flex-col gap-2 rounded-xl border border-line-soft bg-surface px-3.5 pt-3 pb-2">
      <div className="flex items-baseline gap-2 text-[12px] text-ink-3">
        {title}
        {detail && <span className="ms-auto text-ink-4">{detail}</span>}
      </div>
      {children}
    </div>
  )
}

/** The blocks at or under the session's average: a quiet grey that still shows on its surface. */
const QUIET = 'color-mix(in srgb, var(--color-ink-4) 45%, transparent)'

/**
 * A session's Again answers per 20 cards (09c), drawn from its reviews: the blocks above the
 * session's own average in amber, so fatigue shows. Only for a session long enough to have a
 * trend (two blocks).
 */
export function SessionChart({ sessionId }: { sessionId: string }) {
  const t = useT()
  const session = useQueryOrNull('review.session.get', { sessionId })
  const blocks = session?.againPer20 ?? []
  if (!session || blocks.length < 2) return null
  const average = blocks.reduce((sum, n) => sum + n, 0) / blocks.length
  return (
    <ChartBox
      title={t('ask.chart.again')}
      detail={t('ask.chart.cards', { count: session.events.length })}
    >
      <BarSeries
        height={72}
        color={QUIET}
        colors={blocks.map((n) => (n > average ? 'var(--color-amber)' : QUIET))}
        points={blocks.map((n, i) => {
          const from = i * 20 + 1
          const to = Math.min(session.events.length, from + 19)
          return {
            label: String(from),
            value: n,
            tooltip: t('ask.chart.block', { from, to, count: n }),
          }
        })}
      />
    </ChartBox>
  )
}

/**
 * Retention by week (or month) as Explain a trend gave it to the model, against the goal: the
 * numbers it explains, not today's.
 */
export function TrendChart({ intent }: { intent: Extract<ChatIntent, { kind: 'explainStats' }> }) {
  const t = useT()
  const format = useFormat()
  const known = intent.chart.flatMap((point) => (point.retention === null ? [] : [point.retention]))
  if (known.length === 0) return null
  const min = Math.min(intent.goal - 0.05, ...known.map((v) => Math.floor(v * 20) / 20))
  const max = Math.max(intent.goal + 0.05, ...known.map((v) => Math.ceil(v * 20) / 20))
  return (
    <ChartBox
      title={t(intent.bucket === 'week' ? 'stats.retentionWeek' : 'stats.retentionMonth')}
      detail={t('stats.goalLine', { goal: format.percent(intent.goal) })}
    >
      <LineSeries
        height={120}
        goal={intent.goal}
        min={Math.max(0, min)}
        max={Math.min(1, max)}
        points={intent.chart.map((point) => {
          const day = format.day(
            point.start,
            intent.bucket === 'month'
              ? { month: 'short', year: '2-digit' }
              : { day: 'numeric', month: 'short' },
          )
          return {
            label: day,
            value: point.retention,
            tooltip: `${day}: ${point.retention === null ? '–' : format.percent(point.retention, 1)}`,
          }
        })}
      />
    </ChartBox>
  )
}
