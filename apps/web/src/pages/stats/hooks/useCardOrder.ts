import type { StatsCard } from '@keiko/commands'
import type { DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/core'
import { useState, type RefObject } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { landings, nearest, readable, type Landings } from '../lib/cardFlow'
import { reordered } from '../lib/cardSize'

interface Start extends Landings {
  rtl: boolean
}

export function useCardOrder(cards: readonly StatsCard[], grid: RefObject<HTMLElement | null>) {
  const t = useT()
  const { bus } = useDevice()
  const [dragged, setDragged] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ of: readonly StatsCard[]; ids: string[] } | null>(null)
  const [start, setStart] = useState<Start | null>(null)
  const stored = cards.map((card) => card.id)
  const ids = draft?.of === cards ? draft.ids : stored
  const byId = new Map(cards.map((card) => [card.id, card]))

  const save = (id: string, next: string[]) => {
    const beforeId = next[next.indexOf(id) + 1] ?? null
    setDraft({ of: cards, ids: next })
    if (next.join() === stored.join()) return
    bus.execute('stats.card.move', { statsCardId: id, beforeId }).catch((error: unknown) => {
      setDraft(null)
      reportFailure(t, error)
    })
  }

  const orderAt = ({ active, delta }: DragMoveEvent | DragEndEvent) => {
    if (!start) return ids
    const by = { x: start.rtl ? -delta.x : delta.x, y: delta.y }
    const to = nearest(start, by, ids.indexOf(String(active.id)))
    return reordered(stored, String(active.id), stored[to]!)
  }

  return {
    cards: ids.map((id) => byId.get(id)!),
    dragged: dragged === null ? null : (byId.get(dragged) ?? null),
    spots: dragged === null || !start ? null : readable(start, ids.indexOf(dragged)),
    step(id: string, by: 1 | -1) {
      const over = ids[ids.indexOf(id) + by]
      if (over) save(id, reordered(ids, id, over))
    },
    drag: {
      onDragStart({ active }: DragStartEvent) {
        if (!grid.current) return
        const from = ids.indexOf(String(active.id))
        const rtl = getComputedStyle(grid.current).direction === 'rtl'
        setStart({ ...landings(grid.current, from), rtl })
        setDragged(String(active.id))
      },
      onDragMove(event: DragMoveEvent) {
        const next = orderAt(event)
        if (next.join() !== ids.join()) setDraft({ of: cards, ids: next })
      },
      onDragEnd(event: DragEndEvent) {
        setDragged(null)
        save(String(event.active.id), orderAt(event))
      },
      onDragCancel() {
        setDragged(null)
        setDraft(null)
      },
    },
  }
}
