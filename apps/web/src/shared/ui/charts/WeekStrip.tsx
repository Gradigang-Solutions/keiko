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
  // 2026-10-04 was a Sunday.
  const name = (i: number) =>
    format.day(`2026-10-${String(4 + ((first + i) % 7)).padStart(2, '0')}`, { weekday: 'narrow' })
  return (
    <div className="flex gap-1.5">
      {week.map((studied, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1.25">
          {studied ? (
            <StudiedDay day={i === today?.inWeek ? today.day : undefined} />
          ) : (
            <div
              className={cn(
                'h-[22px] w-full rounded-[5px]',
                i === today?.inWeek
                  ? 'border-[1.5px] border-dashed border-brand bg-surface'
                  : 'bg-sidebar',
              )}
            />
          )}
          <span className="text-micro text-ink-4">{name(i)}</span>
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
