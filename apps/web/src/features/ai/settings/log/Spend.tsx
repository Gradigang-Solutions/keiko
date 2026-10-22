import { ChartTooltip } from '@keiko/ui-web/components/chart'
import type { MessageKey } from '@keiko/i18n'
import { Cell, Pie, PieChart } from 'recharts'
import { PointTooltip, type ChartPoint } from '@/components/charts/PointTooltip'
import { ChartFrame } from '@/components/charts/ChartFrame'
import { ColorDot } from '@/components/controls/ColorDot'
import { Metric } from '@/components/figures/Metric'
import { Panel } from '@/components/panel/Panel'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'

export interface SpendCost {
  input: number
  write: number
  read: number
  output: number
  total: number
  unpriced: number
}

/** Fixed colours, never reassigned by rank or by filter. */
const parts = [
  { key: 'input', label: 'settings.costInput', color: 'var(--series-1)' },
  { key: 'write', label: 'settings.costWrite', color: 'var(--series-2)' },
  { key: 'read', label: 'settings.costRead', color: 'var(--series-3)' },
  { key: 'output', label: 'settings.costOutput', color: 'var(--series-4)' },
] as const satisfies readonly { key: keyof SpendCost; label: MessageKey; color: string }[]

/** The legend repeats the donut so no part is told by its colour alone. */
export function Spend({ cost, asOf }: { cost: SpendCost; asOf: string }) {
  const t = useT()
  const format = useFormat()
  const share = (value: number) => (cost.total > 0 ? value / cost.total : 0)
  const points: (ChartPoint & { color: string })[] = parts.map((part) => ({
    label: t(part.label),
    value: cost[part.key],
    color: part.color,
    tooltip: `${t(part.label)} · ${format.usd(cost[part.key])} · ${format.percent(share(cost[part.key]))}`,
  }))
  return (
    <Panel pad="normal" className="flex-row flex-wrap items-center gap-x-8">
      <div className="flex min-w-[200px] flex-1 flex-col gap-1">
        <Metric
          label={t('settings.costTotal')}
          value={format.usd(cost.total)}
          detail={t('settings.costBody', { date: format.day(asOf, { dateStyle: 'medium' }) })}
        />
        {cost.unpriced > 0 && (
          <span className="text-meta text-ink-4">
            {t('settings.costUnpriced', { count: cost.unpriced })}
          </span>
        )}
      </div>
      {cost.total > 0 && (
        <>
          <ChartFrame height={128} width={128}>
            <PieChart>
              <ChartTooltip isAnimationActive={false} content={<PointTooltip />} />
              <Pie
                data={points}
                dataKey="value"
                nameKey="label"
                innerRadius={38}
                outerRadius={62}
                paddingAngle={0}
                stroke="var(--color-surface)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {points.map((point) => (
                  <Cell key={point.label} fill={point.color} />
                ))}
              </Pie>
            </PieChart>
          </ChartFrame>
          <ul className="flex min-w-[240px] flex-col gap-1.5 text-ui">
            {points.map((point) => (
              <li key={point.label} className="flex items-center gap-2.5">
                <ColorDot color={point.color} shape="square" />
                <span className="flex-1 text-ink-2">{point.label}</span>
                <span className="text-end text-ink-1 tabular-nums">
                  {format.usd(point.value ?? 0)}
                </span>
                <span className="w-11 text-end font-mono text-meta text-ink-3">
                  {format.percent(share(point.value ?? 0))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}
