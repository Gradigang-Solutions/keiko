import { ChartTooltip } from '@keiko/ui-web/components/chart'
import { Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { axisTick, ChartFrame } from './ChartFrame'
import { PointTooltip, type ChartPoint } from './PointTooltip'

export function LineSeries({
  points,
  goal,
  min,
  max,
  height = 160,
}: {
  points: readonly ChartPoint[]
  goal: number
  min: number
  max: number
  height?: number
}) {
  const format = useFormat()
  const ticks = [min, goal, max].filter(
    (tick) => tick === goal || Math.abs(tick - goal) > (max - min) * 0.12,
  )
  return (
    <ChartFrame height={height}>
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
        <ReferenceLine y={goal} stroke="var(--color-ink-4)" strokeDasharray="4 4" />
        <ChartTooltip
          cursor={{ stroke: 'var(--color-line)' }}
          isAnimationActive={false}
          content={<PointTooltip />}
        />
        <Line
          dataKey="value"
          type="monotone"
          stroke="var(--color-green)"
          strokeWidth={2}
          dot={{ r: 3, fill: 'var(--color-green)', strokeWidth: 0 }}
          activeDot={{ r: 4.5 }}
          connectNulls
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  )
}
