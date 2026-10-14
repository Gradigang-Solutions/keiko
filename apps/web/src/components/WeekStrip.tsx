import { Check } from 'lucide-react'
import { useFormat } from '@/lib/format'
import { useRead } from '@/lib/read'

/** The week's days, studied ones ticked; the week starts on the day the settings say. */
export function WeekStrip({ week, today }: { week: readonly boolean[]; today?: number }) {
  const format = useFormat()
  const weekStart = useRead(({ settings }) => settings.get('general.weekStart'), [])
  const first = { monday: 1, sunday: 0, saturday: 6 }[weekStart ?? 'monday']
  // 2026-10-04 was a Sunday: weekday names from a known week.
  const name = (i: number) =>
    format.day(`2026-10-${String(4 + ((first + i) % 7)).padStart(2, '0')}`, { weekday: 'narrow' })
  return (
    <div className="flex gap-1.5">
      {week.map((studied, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-[5px]">
          <div
            className={
              studied
                ? 'flex h-[22px] w-full items-center justify-center rounded-[5px] bg-brand-soft text-brand-text'
                : i === today
                  ? 'h-[22px] w-full rounded-[5px] border-[1.5px] border-dashed border-brand bg-surface'
                  : 'h-[22px] w-full rounded-[5px] bg-sidebar'
            }
          >
            {studied && <Check className="size-3" />}
          </div>
          <span className="text-[10.5px] text-ink-4">{name(i)}</span>
        </div>
      ))}
    </div>
  )
}
