import type { StatsCard } from '@keiko/commands'
import type { DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/core'
import { useRef, useState, type RefObject } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { landings, nearest, readable, type Landings } from '../lib/cardFlow'
import { reordered } from '../lib/cardSize'

interface Start extends Landings {
  ids: readonly string[]
  rtl: boolean
}

const sameCards = (a: readonly string[], b: readonly string[]) =>
  a.toSorted().join() === b.toSorted().join()

export function useCardOrder(cards: readonly StatsCard[], grid: RefObject<HTMLElement | null>) {
  const t = useT()
  const { bus } = useDevice()
  const [dragged, setDragged] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ of: readonly StatsCard[]; ids: string[] } | null>(null)
  const [start, setStart] = useState<Start | null>(null)
  const stored = cards.map((card) => card.id)
  const ids = draft?.of === cards ? draft.ids : stored
  const sent = useRef<{ of: readonly StatsCard[]; ids: readonly string[] } | null>(null)
  const byId = new Map(cards.map((card) => [card.id, card]))

  const held = start && dragged !== null && sameCards(start.ids, stored) ? start : null
  if (dragged !== null && !byId.has(dragged)) setDragged(null)

  const save = (id: string, next: string[]) => {
    const beforeId = next[next.indexOf(id) + 1] ?? null
    setDraft({ of: cards, ids: next })
    const last = sent.current?.of === cards ? sent.current.ids : stored
    if (next.join() === last.join()) return
    sent.current = { of: cards, ids: next }
    bus.execute('stats.card.move', { statsCardId: id, beforeId }).catch((error: unknown) => {
      sent.current = null
      setDraft(null)
      reportFailure(t, error)
    })
  }

  const orderAt = ({ active, delta }: DragMoveEvent | DragEndEvent) => {
    if (!held) return null
    const by = { x: held.rtl ? -delta.x : delta.x, y: delta.y }
    const to = nearest(held, by, ids.indexOf(String(active.id)))
    return reordered(held.ids, String(active.id), held.ids[to]!)
  }

  return {
    cards: ids.map((id) => byId.get(id)!),
    dragged: dragged === null ? null : (byId.get(dragged) ?? null),
    spots: held && dragged ? readable(held, ids.indexOf(dragged)) : null,
    step(id: string, by: 1 | -1) {
      const over = ids[ids.indexOf(id) + by]
      if (over) save(id, reordered(ids, id, over))
    },
    drag: {
      onDragStart({ active }: DragStartEvent) {
        if (!grid.current) return
        const from = ids.indexOf(String(active.id))
        const rtl = getComputedStyle(grid.current).direction === 'rtl'
        setStart({ ...landings(grid.current, from), ids, rtl })
        setDragged(String(active.id))
      },
      onDragMove(event: DragMoveEvent) {
        const next = orderAt(event)
        if (next && next.join() !== ids.join()) setDraft({ of: cards, ids: next })
      },
      onDragEnd(event: DragEndEvent) {
        const next = orderAt(event)
        setDragged(null)
        if (next) save(String(event.active.id), next)
        else setDraft(null)
      },
      onDragCancel() {
        setDragged(null)
        setDraft(null)
      },
    },
  }
}
