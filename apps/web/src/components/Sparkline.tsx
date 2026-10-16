import { ChartContainer, ChartTooltip } from '@keiko/ui-web/components/chart'
import { Line, LineChart, YAxis } from 'recharts'
import { Hovered, type ChartPoint } from './ChartTooltip'

/**
 * A small trend line, no axes: smoothed, with each point's value on hover. At least `minSpan` of
 * the values fills its height, so a small drift stays flat.
 */
export function Sparkline({
  points,
  minSpan = 0,
  color = 'var(--color-green)',
  width = 96,
  height = 30,
}: {
  points: readonly ChartPoint[]
  minSpan?: number
  color?: string
  width?: number
  height?: number
}) {
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]))
  const middle = (Math.min(...values) + Math.max(...values)) / 2
  const span = Math.max(minSpan, Math.max(...values) - Math.min(...values))
  return (
    <ChartContainer
      config={{ value: { label: '', color } }}
      className="aspect-auto shrink-0"
      style={{ width, height }}
      dir="ltr"
    >
      <LineChart data={[...points]} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
        <YAxis hide domain={[middle - span / 2, middle + span / 2]} />
        <ChartTooltip
          cursor={{ stroke: 'var(--color-line)' }}
          isAnimationActive={false}
          content={<Hovered />}
          allowEscapeViewBox={{ x: false, y: true }}
        />
        <Line
          dataKey="value"
          type="monotone"
          stroke={color}
          strokeWidth={1.6}
          dot={false}
          activeDot={{ r: 3, strokeWidth: 0 }}
          connectNulls
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  )
}
