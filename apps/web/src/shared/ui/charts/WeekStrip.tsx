import { cn } from '@keiko/ui-web/lib/utils'
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { readView, saveView } from '@/shared/lib/screen/views'

export function WeekStrip({
  week,
  today,
}: {
  week: readonly boolean[]
  today: { day: string; inWeek: number } | undefined
}) {
  const format = useFormat()
  const weekStart = useSettingValue('general.weekStart')
  const first = { monday: 1, sunday: 0, saturday: 6 }[weekStart ?? 'monday']
  const days = week.map((studied, i) => ({
    // 2026-10-04 was a Sunday.
    date: `2026-10-${String(4 + ((first + i) % 7)).padStart(2, '0')}`,
    studied,
    today: i === today?.inWeek ? today.day : undefined,
  }))
  return (
    <div className="flex gap-1.5">
      {days.map((day) => (
        <div key={day.date} className="flex flex-1 flex-col items-center gap-1.25">
          {day.studied ? (
            <StudiedDay day={day.today} />
          ) : (
            <div
              className={cn(
                'h-[22px] w-full rounded-[5px]',
                day.today === undefined
                  ? 'bg-sidebar'
                  : 'border-[1.5px] border-dashed border-brand bg-surface',
              )}
            />
          )}
          <span className="text-micro text-ink-4">
            {format.day(day.date, { weekday: 'narrow' })}
          </span>
        </div>
      ))}
    </div>
  )
}

function StudiedDay({ day }: { day: string | undefined }) {
  const [fresh] = useState(() => day !== undefined && readView('streak.shownDay') !== day)
  useEffect(() => {
    if (day !== undefined) saveView('streak.shownDay', day)
  }, [day])
  return (
    <div
      className={cn(
        'flex h-[22px] w-full items-center justify-center rounded-[5px] bg-brand-soft text-brand-text',
        fresh && 'day-fresh',
      )}
    >
      <Check className="size-3" />
    </div>
  )
}
