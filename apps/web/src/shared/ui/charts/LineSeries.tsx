import { ChartTooltip } from '@keiko/ui-web/components/chart'
import { Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { axisTick } from './axisTick'
import { ChartFrame } from './ChartFrame'
import { PointTooltip, type ChartPoint } from './PointTooltip'

export function LineSeries({
  points,
  goal,
  min,
  max,
  height = 160,
  color = 'var(--color-green)',
}: {
  points: readonly ChartPoint[]
  goal?: number
  min: number
  max: number
  height?: number | 'fill'
  color?: string
}) {
  const format = useFormat()
  const ticks =
    goal === undefined
      ? []
      : [min, goal, max].filter(
          (tick) => tick === goal || Math.abs(tick - goal) > (max - min) * 0.12,
        )
  return (
    <ChartFrame height={height} color={color}>
      <LineChart data={[...points]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
          minTickGap={28}
          tick={axisTick}
        />
        <YAxis
          hide={goal === undefined}
          domain={[min, max]}
          ticks={ticks}
          interval={0}
          tickFormatter={(value: number) => format.percent(value)}
          tickLine={false}
          axisLine={false}
          width={40}
          tick={axisTick}
          allowDataOverflow
        />
        {goal !== undefined && (
          <ReferenceLine y={goal} stroke="var(--color-ink-4)" strokeDasharray="4 4" />
        )}
        <ChartTooltip
          cursor={{ stroke: 'var(--color-line)' }}
          isAnimationActive={false}
          content={<PointTooltip />}
        />
        <Line
          dataKey="value"
          type="monotone"
          stroke={color}
          strokeWidth={2}
          dot={points.length > 60 ? false : { r: 3, fill: color, strokeWidth: 0 }}
          activeDot={{ r: 4.5 }}
          connectNulls
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  )
}
