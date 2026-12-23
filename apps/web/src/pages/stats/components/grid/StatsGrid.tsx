import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import type { StatsCard } from '@keiko/commands'
import { useRef, useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { motionReduced } from '@/shared/lib/screen/motionReduced'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { useCardOrder } from '../../hooks/useCardOrder'
import { useCardScopes } from '../../hooks/useCardScopes'
import { useCompacting } from '../../hooks/useCompacting'
import { useShiftMotion } from '../../hooks/useShiftMotion'
import { useStatsEditor } from '../../hooks/useStatsEditor'
import { settle } from '../../lib/cardMotion'
import { ROW } from '../../lib/cardSize'
import { CardDialog } from '../edit/CardDialog'
import { LandingSpots } from './LandingSpots'
import { ShownStatsCard } from './ShownStatsCard'
import { StatsGridCard } from './StatsGridCard'

const silent = {
  announcements: {
    onDragStart: () => undefined,
    onDragOver: () => undefined,
    onDragEnd: () => undefined,
    onDragCancel: () => undefined,
  },
  screenReaderInstructions: { draggable: '' },
}

const NONE: readonly StatsCard[] = []

export function StatsGrid() {
  const t = useT()
  const phone = usePhone()
  const grid = useRef<HTMLDivElement>(null)
  const { cards: stored, editing } = useStatsEditor()
  const { cards, dragged, spots, step, drag } = useCardOrder(stored ?? NONE, grid)
  const scopeOf = useCardScopes(cards)
  const [edited, setEdited] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const inDialog = cards.find((card) => card.id === edited)
  const compact = useCompacting(
    grid,
    cards.map((card) => card.id),
  )
  useShiftMotion(grid, editing, () => dragged || compact())
  if (stored?.length === 0) return <EmptyNote dashed>{t('stats.noCards')}</EmptyNote>
  return (
    <DndContext sensors={sensors} accessibility={silent} {...drag}>
      <div className="relative" {...(spots && { 'data-dragging': '' })}>
        <div
          ref={grid}
          className={
            phone
              ? 'relative flex flex-col gap-4'
              : 'relative grid grid-cols-2 gap-[16px] lg:grid-cols-4'
          }
          style={phone ? {} : { gridAutoRows: ROW }}
        >
          {cards.map((card, i) => (
            <StatsGridCard
              key={card.id}
              card={card}
              place={`${i + 1}/${cards.length}`}
              scope={scopeOf(card)}
              onStep={(by) => step(card.id, by)}
              onEdit={() => setEdited(card.id)}
            />
          ))}
        </div>
        {spots && <LandingSpots spots={spots} />}
      </div>
      <DragOverlay dropAnimation={motionReduced() ? null : settle}>
        {dragged && (
          <ShownStatsCard card={dragged} scope={scopeOf(dragged)}>
            {(body) => (
              <div className="h-full cursor-grabbing rounded-xl shadow-float">
                <div inert className="h-full">
                  {body}
                </div>
              </div>
            )}
          </ShownStatsCard>
        )}
      </DragOverlay>
      {inDialog && <CardDialog card={inDialog} onClose={() => setEdited(null)} />}
    </DndContext>
  )
}
