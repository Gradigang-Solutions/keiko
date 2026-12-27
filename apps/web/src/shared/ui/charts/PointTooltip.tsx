import { TooltipBox } from './TooltipBox'

export interface ChartPoint {
  label: string
  value: number | null
  tooltip: string
  fill?: string
}

export function PointTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
}) {
  const point = payload?.[0]?.payload as ChartPoint | undefined
  if (!active || !point) return null
  return <TooltipBox>{point.tooltip}</TooltipBox>
}
