import type { StatsCard } from '@keiko/commands'
import { statsCardSpecs } from '@keiko/commands'
import type { useDraggable } from '@dnd-kit/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { GripVertical, Settings2, X } from 'lucide-react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import type { CardSize } from '../../lib/cardSize'
import { IconButton } from '@/shared/ui/buttons/IconButton'

export function CardTools({
  card,
  place,
  listeners,
  resizing,
  onResize,
  onResizeStep,
  onStep,
  onEdit,
}: {
  card: StatsCard
  place: string
  listeners: ReturnType<typeof useDraggable>['listeners']
  resizing: boolean
  onResize: (event: PointerEvent<HTMLElement>) => void
  onResizeStep: (by: CardSize) => void
  onStep: (by: 1 | -1) => void
  onEdit: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const touch = phone ? 'size-11' : ''
  const { width, height } = statsCardSpecs[card.kind]
  const name = card.title ?? t(`stats.kind.${card.kind}`)
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const steps: Record<string, 1 | -1> = {
      ArrowUp: -1,
      ArrowDown: 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowRight: rtl ? -1 : 1,
    }
    const by = steps[event.key]
    if (!by) return
    event.preventDefault()
    if (!event.shiftKey) return onStep(by)
    if (phone) return
    const tall = event.key === 'ArrowUp' || event.key === 'ArrowDown'
    onResizeStep({ width: tall ? 0 : by, height: tall ? by : 0 })
  }
  return (
    <>
      <div
        {...(phone ? {} : listeners)}
        className={cn(
          'absolute inset-0 rounded-xl border border-dashed border-ink-4/50 transition-colors hover:border-brand',
          !phone && 'cursor-grab active:cursor-grabbing',
          resizing && 'border-solid border-brand',
        )}
      />
      <div className="absolute end-2 top-2 flex rounded-md border border-line bg-surface shadow-float">
        <IconButton
          {...listeners}
          label={
            phone
              ? t('stats.moveCard', { name, place })
              : t('stats.moveOrResizeCard', {
                  name,
                  place,
                  size: `${card.width} × ${card.height}`,
                })
          }
          className={cn('cursor-grab touch-none', touch)}
          onKeyDown={onKeyDown}
        >
          <GripVertical />
        </IconButton>
        <IconButton label={t('stats.editCard', { name })} className={touch} onClick={onEdit}>
          <Settings2 />
        </IconButton>
        <IconButton
          label={t('stats.removeCard', { name })}
          className={touch}
          onClick={() => run('stats.card.delete', { statsCardId: card.id })}
        >
          <X />
        </IconButton>
      </div>
      {!phone && (width.min < 4 || height.min < height.max) && (
        <span
          aria-hidden
          onPointerDown={onResize}
          className="absolute end-0 bottom-0 flex size-7 cursor-nwse-resize touch-none items-end justify-end p-1.5 rtl:cursor-nesw-resize"
        >
          <span className="size-3 rounded-ee-md border-e-2 border-b-2 border-ink-4" />
        </span>
      )}
    </>
  )
}
