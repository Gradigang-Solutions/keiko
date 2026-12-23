import type { StatsCard } from '@keiko/commands'
import { BarSeries } from '@/shared/ui/charts/BarSeries'
import { LineSeries } from '@/shared/ui/charts/LineSeries'
import type { ChartPoint } from '@/shared/ui/charts/PointTooltip'

export function TrendChart({
  chart = 'bars',
  points,
  color,
}: {
  chart?: StatsCard['chart']
  points: readonly ChartPoint[]
  color: string
}) {
  if (chart === 'bars') return <BarSeries height="fill" color={color} points={points} />
  const max = Math.max(1, ...points.map((point) => point.value ?? 0))
  return <LineSeries height="fill" color={color} points={points} min={0} max={max} />
}
