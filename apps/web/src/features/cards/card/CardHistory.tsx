import { cn } from '@keiko/ui-web/lib/utils'
import { type PointerEvent, useState } from 'react'
import { useFormat } from '@/lib/i18n/useFormat'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { TooltipBox } from '@/components/charts/TooltipBox'
import { gradeColors } from '@/components/figures/gradeColors'

interface Hovered {
  label: string
  left: number
  top: number
  align: 'start' | 'center' | 'end'
}

/** A mark per review, reset and due date change, labelled on hover. */
export function CardHistory({ cardId }: { cardId: string }) {
  const t = useT()
  const format = useFormat()
  const history = useQuery('card.timeline.get', { cardId })
  // Not a `title`: it waits, and often doesn't come.
  const [hovered, setHovered] = useState<Hovered | null>(null)
  type Entry = NonNullable<typeof history>[number]
  const labelOf = (entry: Entry) =>
    entry.kind === 'review'
      ? metaLine([
          t(`review.rating.${entry.rating}`),
          format.date(entry.at, { dateStyle: 'medium' }),
          ...(entry.imported ? [t('editor.history.fromAnki')] : []),
        ])
      : t(entry.kind === 'forget' ? 'editor.history.reset' : 'editor.history.dueDate')
  if (!history || history.length === 0) return null
  return (
    <div className="relative" onPointerLeave={() => setHovered(null)}>
      <div className="flex flex-wrap items-center gap-1" aria-label={t('editor.history')}>
        {history.map((entry, i) => {
          const label = labelOf(entry)
          const hover = (event: PointerEvent<HTMLSpanElement>) => {
            const mark = event.currentTarget
            const width = mark.parentElement?.clientWidth ?? 0
            const center = mark.offsetLeft + mark.offsetWidth / 2
            setHovered({
              label,
              left: center,
              top: mark.offsetTop,
              align: center < 80 ? 'start' : center > width - 80 ? 'end' : 'center',
            })
          }
          return entry.kind === 'review' ? (
            <span
              key={i}
              aria-label={label}
              onPointerEnter={hover}
              className="size-3 rounded-swatch"
              style={
                entry.scheduled
                  ? { background: gradeColors[entry.rating].value }
                  : { boxShadow: `inset 0 0 0 1.5px ${gradeColors[entry.rating].value}` }
              }
            />
          ) : (
            <span
              key={i}
              aria-label={label}
              onPointerEnter={hover}
              className="h-3.5 w-0.5 rounded bg-ink-3"
            />
          )
        })}
      </div>
      {hovered && (
        <TooltipBox
          className={cn(
            'absolute z-10 -translate-y-full',
            hovered.align === 'center' && '-translate-x-1/2',
            hovered.align === 'end' && '-translate-x-full',
          )}
          style={{
            left: hovered.align === 'start' ? 0 : hovered.align === 'end' ? '100%' : hovered.left,
            top: hovered.top - 4,
          }}
        >
          {hovered.label}
        </TooltipBox>
      )}
    </div>
  )
}
