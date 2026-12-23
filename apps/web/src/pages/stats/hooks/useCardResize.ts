import type { StatsCard } from '@keiko/commands'
import { useState, type PointerEvent, type RefObject } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { sizeAt, steppedSize, type CardSize } from '../lib/cardSize'

export function useCardResize(card: StatsCard, cell: RefObject<HTMLElement | null>) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<{ of: StatsCard; size: CardSize } | null>(null)
  const [resizing, setResizing] = useState(false)
  const size = draft?.of === card ? draft.size : { width: card.width, height: card.height }

  const save = (next: CardSize) => {
    setDraft({ of: card, size: next })
    bus.execute('stats.card.update', { statsCardId: card.id, ...next }).catch((error: unknown) => {
      setDraft(null)
      reportFailure(t, error)
    })
  }

  const onStep = (by: CardSize) => {
    const element = cell.current
    const grid = element?.parentElement
    if (!element || !grid) return
    const tracks = getComputedStyle(grid).gridTemplateColumns
    const next = steppedSize(
      { ...card, ...size },
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: Number.parseFloat(tracks), count: tracks.split(' ').length },
      by,
    )
    if (next.width !== size.width || next.height !== size.height) save(next)
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const element = cell.current
    const grid = element?.parentElement
    if (!element || !grid || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const style = getComputedStyle(grid)
    const column = Number.parseFloat(style.gridTemplateColumns)
    const rtl = style.direction === 'rtl'
    const { offsetLeft, offsetTop, offsetWidth } = element
    const sizeOf = (x: number, y: number) => {
      const box = grid.getBoundingClientRect()
      const left = box.left + offsetLeft
      return sizeAt(
        card,
        { width: rtl ? left + offsetWidth - x : x - left, height: y - box.top - offsetTop },
        column,
      )
    }
    const start = sizeOf(event.clientX, event.clientY)
    let next: CardSize = { width: card.width, height: card.height }
    setResizing(true)

    const move = ({ clientX, clientY }: globalThis.PointerEvent) => {
      const at = sizeOf(clientX, clientY)
      next = {
        width: at.width === start.width ? card.width : at.width,
        height: at.height === start.height ? card.height : at.height,
      }
      setDraft({ of: card, size: next })
    }
    const done = (saved: boolean) => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', finish)
      handle.removeEventListener('pointercancel', cancel)
      setResizing(false)
      if (!saved || (next.width === card.width && next.height === card.height)) {
        setDraft(null)
        return
      }
      save(next)
    }
    const finish = () => done(true)
    const cancel = () => done(false)
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', finish)
    handle.addEventListener('pointercancel', cancel)
  }

  return { size, resizing, onPointerDown, onStep }
}
