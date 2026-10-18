import { ChartContainer, ChartTooltip } from '@keiko/ui-web/components/chart'
import type { MessageKey } from '@keiko/i18n'
import { Cell, Pie, PieChart } from 'recharts'
import { Hovered, type ChartPoint } from '@/components/ChartTooltip'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'

/** What requests cost at list prices, by what they were charged for (`ai.usage.get`). */
export interface SpendCost {
  input: number
  write: number
  read: number
  output: number
  total: number
  unpriced: number
}

/** The four charges, each in its fixed chart colour (never reassigned by rank or by filter). */
const parts = [
  { key: 'input', label: 'settings.costInput', color: 'var(--series-1)' },
  { key: 'write', label: 'settings.costWrite', color: 'var(--series-2)' },
  { key: 'read', label: 'settings.costRead', color: 'var(--series-3)' },
  { key: 'output', label: 'settings.costOutput', color: 'var(--series-4)' },
] as const satisfies readonly { key: keyof SpendCost; label: MessageKey; color: string }[]

/**
 * The range's estimated spend (08c): its total at list prices, a donut of its four charges (a
 * surface gap between them, a tooltip on each) and the same as a legend with amounts and shares,
 * so no part is told by its colour alone.
 */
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
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-line bg-surface px-5 py-4">
      <div className="flex min-w-[200px] flex-1 flex-col gap-1">
        <span className="text-[12.5px] text-ink-3">{t('settings.costTotal')}</span>
        <span className="text-[28px] font-semibold tracking-[-0.01em] tabular-nums">
          {format.usd(cost.total)}
        </span>
        <span className="text-[12px] text-ink-4">
          {t('settings.costBody', { date: format.day(asOf, { dateStyle: 'medium' }) })}
        </span>
        {cost.unpriced > 0 && (
          <span className="text-[12px] text-ink-4">
            {t('settings.costUnpriced', { count: cost.unpriced })}
          </span>
        )}
      </div>
      {cost.total > 0 && (
        <>
          <ChartContainer
            config={Object.fromEntries(
              points.map((point) => [point.label, { label: point.label, color: point.color }]),
            )}
            className="aspect-square h-[128px] shrink-0"
          >
            <PieChart>
              <ChartTooltip isAnimationActive={false} content={<Hovered />} />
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
          </ChartContainer>
          <ul className="flex min-w-[240px] flex-col gap-1.5 text-[13px]">
            {points.map((point) => (
              <li key={point.label} className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-[3px]"
                  style={{ background: point.color }}
                />
                <span className="flex-1 text-ink-2">{point.label}</span>
                <span className="text-end text-ink-1 tabular-nums">
                  {format.usd(point.value ?? 0)}
                </span>
                <span className="w-11 text-end font-mono text-[12px] text-ink-3">
                  {format.percent(share(point.value ?? 0))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
