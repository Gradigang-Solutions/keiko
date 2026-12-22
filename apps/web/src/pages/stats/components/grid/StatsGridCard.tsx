import { useDraggable } from '@dnd-kit/core'
import type { StatsCard } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { usePhone } from '@/shared/hooks/usePhone'
import { motionReduced } from '@/shared/lib/screen/motionReduced'
import type { CardScope } from '../../hooks/useCardScopes'
import { useCardResize } from '../../hooks/useCardResize'
import { useStatsEditor } from '../../hooks/useStatsEditor'
import { CardTools } from './CardTools'
import { ShownStatsCard } from './ShownStatsCard'

const spans: Record<number, string> = {
  1: '',
  2: 'col-span-2',
  3: 'col-span-2 lg:col-span-3',
  4: 'col-span-2 lg:col-span-4',
}

function reveal(element: HTMLElement) {
  const card = element.getBoundingClientRect()
  const page = element.closest('main')?.getBoundingClientRect()
  const onScreen = page && card.top < page.bottom && card.bottom > page.top
  element.scrollIntoView({
    block: onScreen ? 'nearest' : 'center',
    behavior: motionReduced() ? 'auto' : 'smooth',
  })
}

export function StatsGridCard({
  card,
  place,
  scope,
  onStep,
  onEdit,
}: {
  card: StatsCard
  place: string
  scope: CardScope
  onStep: (by: 1 | -1) => void
  onEdit: () => void
}) {
  const phone = usePhone()
  const cell = useRef<HTMLDivElement>(null)
  const { editing, added, setAdded } = useStatsEditor()
  const { size, resizing, onPointerDown, onStep: onResizeStep } = useCardResize(card, cell)
  const drag = useDraggable({ id: card.id, disabled: !editing })
  const { width, height } = size
  const shown = useMemo(() => ({ ...card, width, height }), [card, width, height])
  useLayoutEffect(() => {
    for (const scroller of cell.current?.querySelectorAll('[data-scroll-end]') ?? [])
      scroller.scrollLeft = scroller.scrollWidth
  }, [place])
  const isNew = added === card.id
  useEffect(() => {
    if (!isNew) return
    if (cell.current) reveal(cell.current)
    setAdded(null)
  }, [isNew, setAdded])
  return (
    <ShownStatsCard card={shown} scope={scope}>
      {(body, rows) => (
        <div
          ref={(element) => {
            cell.current = element
            drag.setNodeRef(element)
          }}
          className={cn(
            'relative min-w-0 scroll-my-4 transition-opacity',
            !phone && spans[size.width],
            resizing && 'z-10',
            drag.isDragging ? 'opacity-0 transition-none' : 'in-data-dragging:opacity-50',
          )}
          style={phone ? {} : { gridRow: `span ${rows}` }}
        >
          <div inert={editing} className="h-full">
            {body}
          </div>
          {editing && (
            <div className="absolute inset-0 in-data-dragging:opacity-0">
              <CardTools
                card={shown}
                place={place}
                listeners={drag.listeners}
                resizing={resizing}
                onResize={onPointerDown}
                onResizeStep={onResizeStep}
                onStep={onStep}
                onEdit={onEdit}
              />
            </div>
          )}
        </div>
      )}
    </ShownStatsCard>
  )
}
