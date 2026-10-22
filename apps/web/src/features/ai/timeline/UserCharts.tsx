import type { ChatEntry, ChatIntent } from '@keiko/commands'
import type { ReactNode } from 'react'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { BarSeries } from '@/components/charts/BarSeries'
import { LineSeries } from '@/components/charts/LineSeries'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useQueryOrNull } from '@/lib/read/useQuery'

/** A session's or a trend's chart in your message: what the AI was asked about. */
export function UserCharts({ entry }: { entry: Extract<ChatEntry, { role: 'user' }> }) {
  const sessions = (entry.context ?? []).flatMap((item) =>
    item.kind === 'session' ? [item.id] : [],
  )
  return (
    <>
      {sessions.map((id) => (
        <SessionChart key={id} sessionId={id} />
      ))}
      {entry.intent?.kind === 'explainStats' && <TrendChart intent={entry.intent} />}
    </>
  )
}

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
    <Panel pad="compact" className="w-[420px] max-w-[85%]">
      <PanelTitle title={title} size="ui" {...(detail ? { detail } : {})} />
      {children}
    </Panel>
  )
}

const QUIET = 'color-mix(in srgb, var(--color-ink-4) 45%, transparent)'

function SessionChart({ sessionId }: { sessionId: string }) {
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

/** The numbers the model was given to explain, not today's. */
function TrendChart({ intent }: { intent: Extract<ChatIntent, { kind: 'explainStats' }> }) {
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
