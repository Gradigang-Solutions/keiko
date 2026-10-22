import { TooltipBox } from './charts/TooltipBox'

export interface ChartPoint {
  label: string
  value: number | null
  tooltip: string
}

export function Hovered({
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
