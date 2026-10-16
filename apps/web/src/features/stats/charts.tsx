import { ChartContainer, ChartTooltip } from '@keiko/ui-web/components/chart'
import { cn } from 'cn'
import { useLayoutEffect, useRef, useState } from 'react'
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

/** A study day (`YYYY-MM-DD`) plus `days`. */
export function addDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d! + days))
  return date.toISOString().slice(0, 10)
}

/** Study days from `from` to `to` (`YYYY-MM-DD`), `to` excluded. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** A day's shade by its review count: fixed steps, so a busy day reads the same in any range. */
const shadeSteps = [1, 50, 100, 200] as const
const shades = ['bg-line-soft', 'bg-brand/20', 'bg-brand/40', 'bg-brand/65', 'bg-brand']
const level = (count: number) => shadeSteps.filter((step) => count >= step).length

/**
 * Reviews per day as a calendar of weeks (columns) and weekdays (rows), five shades of the
 * accent: the weeks from `start` to `today`, starting on `weekStart` (0 Sunday … 6). Above the
 * months, the year at the first one and at each January. Wider than its space, it scrolls, showing today first.
 */
export function Heatmap({
  counts,
  start,
  today,
  weekStart,
  label,
}: {
  counts: ReadonlyMap<string, number>
  start: string
  today: string
  weekStart: number
  label: (day: string, count: number) => string
}) {
  const format = useFormat()
  const scroller = useRef<HTMLDivElement>(null)
  // The day under the pointer, and where its square is: one box says it, at once.
  const [hovered, setHovered] = useState<{ day: string; left: number; top: number } | null>(null)
  const weekday = new Date(`${start}T00:00:00Z`).getUTCDay()
  const first = addDay(start, -((weekday - weekStart + 7) % 7))
  const weeks = Math.floor(daysBetween(first, today) / 7) + 1
  const columns = Array.from({ length: weeks }, (_week, w) =>
    Array.from({ length: 7 }, (_day, d) => addDay(first, w * 7 + d)),
  )
  // A label where a month starts, but not in the last two columns or just before the next one (a
  // first week that's mostly the month before); the first shown and each January also get the year, on the row above.
  const starts = columns.flatMap((days, w) =>
    w === 0 || columns[w - 1]![0]!.slice(0, 7) !== days[0]!.slice(0, 7) ? [w] : [],
  )
  const labels = new Map<number, { month: string; year: boolean }>()
  starts.forEach((w, i) => {
    const next = starts[i + 1] ?? weeks
    if (w >= weeks - 2 || next - w < 3) return
    const month = columns[w]![0]!.slice(0, 7)
    labels.set(w, { month, year: labels.size === 0 || month.endsWith('-01') })
  })
  // The box goes under the square in the upper rows, over it in the lower ones: the scroller
  // clips what's outside it.
  const below = hovered !== null && hovered.top <= 60
  useLayoutEffect(() => {
    const element = scroller.current
    if (element) element.scrollLeft = element.scrollWidth
  }, [weeks])
  return (
    <div ref={scroller} className="relative flex flex-col gap-1.5 overflow-x-auto" dir="ltr">
      <div className="flex flex-col gap-0.5">
        <div className="flex gap-[3px] text-[10.5px] text-ink-4">
          {columns.map((_days, w) => {
            const mark = labels.get(w)
            return (
              <span key={w} className="w-[13px] shrink-0 overflow-visible whitespace-nowrap">
                {mark?.year ? format.day(`${mark.month}-01`, { year: 'numeric' }) : ''}
              </span>
            )
          })}
        </div>
        <div className="flex gap-[3px] text-[10.5px] text-ink-4">
          {columns.map((_days, w) => {
            const mark = labels.get(w)
            return (
              <span key={w} className="w-[13px] shrink-0 overflow-visible whitespace-nowrap">
                {mark ? format.day(`${mark.month}-01`, { month: 'short' }) : ''}
              </span>
            )
          })}
        </div>
      </div>
      <div
        className="flex gap-[3px]"
        role="img"
        aria-label={label(today, counts.get(today) ?? 0)}
        onPointerLeave={() => setHovered(null)}
      >
        {columns.map((days, w) => (
          <div key={w} className="flex flex-col gap-[3px]">
            {days.map((day) => {
              const count = counts.get(day) ?? 0
              const shown = day >= start && day <= today
              return (
                <span
                  key={day}
                  onPointerEnter={(event) => {
                    if (!shown) return
                    const square = event.currentTarget
                    setHovered({ day, left: square.offsetLeft, top: square.offsetTop })
                  }}
                  className={cn(
                    'size-[13px] rounded-[3px]',
                    shown ? shades[level(count)] : 'bg-transparent',
                  )}
                />
              )
            })}
          </div>
        ))}
      </div>
      {hovered && (
        <div
          className={cn(
            'pointer-events-none absolute z-10 -translate-x-1/2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] whitespace-nowrap text-ink-1 shadow-sm',
            !below && '-translate-y-full',
          )}
          style={{ left: hovered.left + 6, top: below ? hovered.top + 17 : hovered.top - 4 }}
        >
          {label(hovered.day, counts.get(hovered.day) ?? 0)}
        </div>
      )}
    </div>
  )
}

/** A point of a chart: its axis label, its value, what hovering it says. */
export interface ChartPoint {
  label: string
  value: number | null
  tooltip: string
}

/** The box hovering a bar or a point shows: at once, as the pointer moves over its column. */
function Hovered({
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

const axisTick = { fontSize: 11, fill: 'var(--color-ink-4)' }

/**
 * Bars, one per point, in `color` (the first in the accent, with `accentFirst`). When the first
 * towers over the rest (a backlog due today), the scale follows the rest and the first is cut,
 * its value written above it, so the days after it stay readable.
 */
export function BarSeries({
  points,
  color,
  accentFirst = false,
  height = 140,
}: {
  points: readonly ChartPoint[]
  color: string
  accentFirst?: boolean
  height?: number
}) {
  const format = useFormat()
  const values = points.map((point) => point.value ?? 0)
  const rest = Math.max(0, ...values.slice(1))
  const cut = values.length > 1 && rest > 0 && values[0]! > rest * 3
  const top = cut ? rest * 1.25 : Math.max(1, ...values)
  const data = points.map((point, i) => ({
    ...point,
    // A cut bar stands at the top, its value written above it.
    value: cut && i === 0 ? top : (point.value ?? 0),
    note: cut && i === 0 ? format.number(values[0]!) : '',
  }))
  return (
    <ChartContainer
      config={{ value: { label: '', color } }}
      className="aspect-auto w-full"
      style={{ height }}
      dir="ltr"
    >
      <BarChart data={data} margin={{ top: 14, right: 0, bottom: 0, left: 0 }}>
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
          minTickGap={28}
          tick={axisTick}
        />
        <YAxis hide domain={[0, top]} />
        <ChartTooltip
          cursor={{ fill: 'var(--color-pane)' }}
          isAnimationActive={false}
          content={<Hovered />}
        />
        <Bar dataKey="value" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {data.map((point, i) => (
            <Cell key={point.label} fill={accentFirst && i === 0 ? 'var(--color-brand)' : color} />
          ))}
          <LabelList
            dataKey="note"
            content={({ x, y, value }) => (
              <text
                x={Number(x)}
                y={Number(y) - 4}
                fill="var(--color-ink-2)"
                fontSize={11}
                className="font-mono"
              >
                {value}
              </text>
            )}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

/**
 * Values from 0 to 1 (null where there's none) as a line against a dashed goal, on an axis from
 * `min` to `max` whose ticks (the bounds and the goal) sit where their values are.
 */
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
  // The goal's tick always shows; a bound's only when it doesn't crowd it.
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

/** Shares as bars, one row each: its label, the bar, the percentage. */
export function Shares({
  rows,
}: {
  rows: readonly { label: string; share: number; color: string }[]
}) {
  const format = useFormat()
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-3 text-[13px]">
          <span className="w-14 shrink-0 text-ink-2">{row.label}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft">
            <span
              className={cn('block h-full rounded-full', row.color)}
              style={{ width: `${row.share * 100}%` }}
            />
          </span>
          <span className="w-11 text-end font-mono text-[12px] text-ink-3">
            {format.percent(row.share)}
          </span>
        </div>
      ))}
    </div>
  )
}
