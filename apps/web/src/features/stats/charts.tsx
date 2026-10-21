import { cn } from 'cn'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useFormat } from '@/lib/format'

export function addDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d! + days))
  return date.toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** Fixed steps, so a busy day reads the same in any range. */
const shadeSteps = [1, 50, 100, 200] as const
const shades = ['bg-line-soft', 'bg-brand/20', 'bg-brand/40', 'bg-brand/65', 'bg-brand']
const level = (count: number) => shadeSteps.filter((step) => count >= step).length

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
  const [hovered, setHovered] = useState<{ day: string; square: DOMRect } | null>(null)
  const weekday = new Date(`${start}T00:00:00Z`).getUTCDay()
  const first = addDay(start, -((weekday - weekStart + 7) % 7))
  const weeks = Math.floor(daysBetween(first, today) / 7) + 1
  const columns = Array.from({ length: weeks }, (_week, w) =>
    Array.from({ length: 7 }, (_day, d) => addDay(first, w * 7 + d)),
  )
  // Not in the last two columns or just before the next month (a first week mostly the month before).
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
                  onPointerEnter={(event) =>
                    setHovered(
                      shown && count > 0
                        ? { day, square: event.currentTarget.getBoundingClientRect() }
                        : null,
                    )
                  }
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
        <DayBox square={hovered.square} onGone={() => setHovered(null)}>
          {label(hovered.day, counts.get(hovered.day) ?? 0)}
        </DayBox>
      )}
    </div>
  )
}

/** Over the page: the scroller would clip it. */
function DayBox({
  square,
  onGone,
  children,
}: {
  square: DOMRect
  onGone: () => void
  children: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const { width, height } = box.current!.getBoundingClientRect()
    const margin = 8
    const room = document.documentElement.clientWidth - width - margin
    const left = Math.max(margin, Math.min(square.left + square.width / 2 - width / 2, room))
    const above = square.top - 4 - height
    setPlace({ left, top: above >= margin ? above : square.bottom + 4 })
  }, [square, children])
  useEffect(() => {
    window.addEventListener('scroll', onGone, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', onGone, { capture: true })
  }, [onGone])
  return createPortal(
    <div
      ref={box}
      className="pointer-events-none fixed z-50 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] whitespace-nowrap text-ink-1 shadow-sm"
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {children}
    </div>,
    document.body,
  )
}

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
