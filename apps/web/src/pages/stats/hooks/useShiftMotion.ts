import { useLayoutEffect, useRef, type RefObject } from 'react'
import { motionReduced } from '@/shared/lib/screen/motionReduced'
import { CARD_MOTION } from '../lib/cardMotion'

const shiftOf = (element: Element) => {
  const [x = 0, y = 0] = getComputedStyle(element).translate.split(' ').map(Number.parseFloat)
  return { x: x || 0, y }
}

export function useShiftMotion(
  container: RefObject<HTMLElement | null>,
  active: boolean,
  onLayout: () => void,
) {
  const places = useRef(new Map<Element, { left: number; top: number }>())
  const running = useRef(new WeakMap<Element, Animation>())
  const width = useRef(0)
  const track = useRef(() => {})
  const watched = useRef<{ observer: ResizeObserver; cells: Set<Element> } | null>(null)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => track.current())
    watched.current = { observer, cells: new Set() }
    return () => {
      observer.disconnect()
      watched.current = null
    }
  }, [])

  // react-doctor-disable-next-line react-doctor/effect-needs-cleanup -- the effect above disconnects the observer
  useLayoutEffect(() => {
    track.current = () => {
      const grid = container.current
      const before = places.current
      const after = new Map<Element, { left: number; top: number }>()
      const rescaled = grid?.offsetWidth !== width.current
      width.current = grid?.offsetWidth ?? 0
      for (const child of grid?.children ?? []) {
        const { offsetLeft: left, offsetTop: top } = child as HTMLElement
        after.set(child, { left, top })
        const from = before.get(child)
        if (!active || rescaled || !from || motionReduced()) continue
        if (from.left === left && from.top === top) continue
        const shift = shiftOf(child)
        const [x, y] = [from.left + shift.x - left, from.top + shift.y - top]
        running.current.get(child)?.cancel()
        running.current.set(
          child,
          child.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], CARD_MOTION),
        )
      }
      places.current = after
      onLayout()
    }
    track.current()
    const { observer, cells } = watched.current!
    for (const cell of cells) {
      if (places.current.has(cell)) continue
      observer.unobserve(cell)
      cells.delete(cell)
    }
    for (const cell of places.current.keys()) {
      if (cells.has(cell)) continue
      observer.observe(cell)
      cells.add(cell)
    }
  })
}
