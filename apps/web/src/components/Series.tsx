import { ChartContainer, ChartTooltip } from '@keiko/ui-web/components/chart'
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts'
import { useFormat } from '@/lib/format'
import { Hovered, type ChartPoint } from './ChartTooltip'

const axisTick = { fontSize: 11, fill: 'var(--color-ink-4)' }

export function BarSeries({
  points,
  color,
  colors,
  height = 140,
  ticks = 'some',
  values = false,
  minHeight = 0,
}: {
  points: readonly ChartPoint[]
  color: string
  colors?: readonly string[]
  height?: number
  ticks?: 'some' | 'all' | 'none'
  values?: boolean
  minHeight?: number
}) {
  const format = useFormat()
  const data = points.map((point) => ({ ...point, value: point.value ?? 0 }))
  return (
    <ChartContainer
      config={{ value: { label: '', color } }}
      className="aspect-auto w-full"
      style={{ height }}
      dir="ltr"
    >
      <BarChart data={data} margin={{ top: values ? 18 : 4, right: 0, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="label"
          hide={ticks === 'none'}
          tickLine={false}
          axisLine={false}
          interval={ticks === 'all' ? 0 : 'preserveStartEnd'}
          minTickGap={ticks === 'all' ? 0 : 28}
          tick={axisTick}
        />
        <YAxis hide domain={[0, 'dataMax']} />
        <ChartTooltip cursor={false} isAnimationActive={false} content={<Hovered />} />
        <Bar
          dataKey="value"
          fill={color}
          radius={[2, 2, 0, 0]}
          minPointSize={minHeight}
          isAnimationActive={false}
        >
          {colors?.map((fill, i) => (
            <Cell key={i} fill={fill} />
          ))}
          {values && (
            <LabelList
              dataKey="value"
              position="top"
              offset={6}
              formatter={(value: unknown) => format.number(Number(value))}
              className="font-mono"
              fontSize={10.5}
              fill="var(--color-ink-4)"
            />
          )}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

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
    <ChartContainer
      config={{ value: { label: '', color: 'var(--color-green)' } }}
      className="aspect-auto w-full"
      style={{ height }}
      dir="ltr"
    >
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
          content={<Hovered />}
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
    </ChartContainer>
  )
}
