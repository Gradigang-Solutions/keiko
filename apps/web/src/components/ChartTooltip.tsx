/** A chart's point: its label on the axis, its value (null where there's none) and what hovering it says. */
export interface ChartPoint {
  label: string
  value: number | null
  tooltip: string
}

/** The box hovering a bar or a point shows: at once, as the pointer moves over its column. */
export function Hovered({
  active,
  payload,
}: {
  active?: boolean
  payload?: readonly { payload?: unknown }[]
}) {
  const point = payload?.[0]?.payload as ChartPoint | undefined
  if (!active || !point) return null
  return (
    <div className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink-1 shadow-sm">
      {point.tooltip}
    </div>
  )
}
