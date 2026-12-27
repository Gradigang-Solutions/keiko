import { ChartTooltip } from '@keiko/ui-web/components/chart'
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from 'recharts'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { axisTick } from './axisTick'
import { ChartFrame } from './ChartFrame'
import { PointTooltip, type ChartPoint } from './PointTooltip'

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
  height?: number | 'fill'
  ticks?: 'some' | 'all' | 'none'
  values?: boolean
  minHeight?: number
}) {
  const format = useFormat()
  const data = points.map((point) => ({ ...point, value: point.value ?? 0 }))
  return (
    <ChartFrame color={color} height={height}>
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
        <ChartTooltip cursor={false} isAnimationActive={false} content={<PointTooltip />} />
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
    </ChartFrame>
  )
}
