import { cn } from 'cn'
import { useLayoutEffect, useRef } from 'react'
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
  useLayoutEffect(() => {
    const element = scroller.current
    if (element) element.scrollLeft = element.scrollWidth
  }, [weeks])
  return (
    <div ref={scroller} className="flex flex-col gap-1.5 overflow-x-auto" dir="ltr">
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
      <div className="flex gap-[3px]" role="img" aria-label={label(today, counts.get(today) ?? 0)}>
        {columns.map((days, w) => (
          <div key={w} className="flex flex-col gap-[3px]">
            {days.map((day) => {
              const count = counts.get(day) ?? 0
              const shown = day >= start && day <= today
              return (
                <span
                  key={day}
                  title={shown ? label(day, count) : undefined}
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
    </div>
  )
}

/** Bars from the start: `accent` marks some (today), `strong` others (the next week). */
export function Bars({
  values,
  height = 120,
  tone,
  title,
}: {
  values: readonly number[]
  height?: number
  tone: (index: number) => 'accent' | 'strong' | 'muted'
  title: (index: number) => string
}) {
  const max = Math.max(1, ...values)
  return (
    <div className="flex items-end gap-[3px]" style={{ height }} dir="ltr">
      {values.map((value, i) => (
        <span
          key={i}
          title={title(i)}
          className={cn(
            'min-w-0 flex-1 rounded-t-[2px]',
            tone(i) === 'accent' ? 'bg-brand' : tone(i) === 'strong' ? 'bg-ink-4/70' : 'bg-line',
          )}
          style={{ height: `${value === 0 ? 1 : Math.max(3, (value / max) * 100)}%` }}
        />
      ))}
    </div>
  )
}

/**
 * A line of values (0–1, null where there's none) against a dashed goal, its axis from `min`
 * to `max`; points spread evenly.
 */
export function Line({
  values,
  goal,
  min,
  max,
  height = 140,
  title,
}: {
  values: readonly (number | null)[]
  goal: number
  min: number
  max: number
  height?: number
  title: (index: number) => string
}) {
  const format = useFormat()
  const width = 600
  const y = (v: number) => height - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * height
  const x = (i: number) => (values.length < 2 ? width / 2 : (i / (values.length - 1)) * width)
  const points = values
    .map((v, i) => (v === null ? null : ([x(i), y(v)] as const)))
    .filter((p): p is readonly [number, number] => p !== null)
  const path = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')
  const area =
    points.length > 1 ? `${path} L${points.at(-1)![0]},${height} L${points[0]![0]},${height} Z` : ''
  return (
    <div className="flex gap-2" dir="ltr">
      <div className="flex flex-col justify-between text-[10.5px] text-ink-4" style={{ height }}>
        <span>{format.percent(max)}</span>
        <span>{format.percent(goal)}</span>
        <span>{format.percent(min)}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="min-w-0 flex-1 overflow-visible"
        style={{ height }}
        role="img"
      >
        <line
          x1={0}
          x2={width}
          y1={y(goal)}
          y2={y(goal)}
          stroke="var(--ink-4)"
          strokeDasharray="4 4"
          vectorEffect="non-scaling-stroke"
        />
        {area && <path d={area} fill="var(--green)" opacity={0.08} />}
        {path && (
          <path
            d={path}
            fill="none"
            stroke="var(--green)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {points.map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r={3} fill="var(--green)">
            <title>{title(values.findIndex((_, j) => x(j) === px))}</title>
          </circle>
        ))}
      </svg>
    </div>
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
