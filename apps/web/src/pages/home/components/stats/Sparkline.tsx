import { ChartTooltip } from '@keiko/ui-web/components/chart'
import { Line, LineChart, YAxis } from 'recharts'
import { PointTooltip, type ChartPoint } from '@/shared/ui/charts/PointTooltip'
import { ChartFrame } from '@/shared/ui/charts/ChartFrame'

export function Sparkline({
  points,
  minSpan = 0,
  color = 'var(--color-green)',
  width,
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
    <ChartFrame color={color} height={height} {...(width !== undefined && { width })}>
      <LineChart
        accessibilityLayer={false}
        data={[...points]}
        margin={{ top: 2, right: 2, bottom: 2, left: 2 }}
      >
        <YAxis hide domain={[middle - span / 2, middle + span / 2]} />
        <ChartTooltip
          cursor={{ stroke: 'var(--color-line)' }}
          isAnimationActive={false}
          content={<PointTooltip />}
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
    </ChartFrame>
  )
}
