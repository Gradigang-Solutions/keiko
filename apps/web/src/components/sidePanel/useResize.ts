import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

const STEP = 16

/**
 * A panel's width, set by dragging the separator on its `edge` or with the arrow keys on it. The
 * panel overlays what's beside it: the width is its own, nothing reflows to make room.
 */
export function useResize({
  width,
  min,
  max,
  edge,
  label,
  onResize,
}: {
  width: number
  min: number
  /** The share of the window it may take, and an upper bound in pixels. */
  max: { share: number; cap?: number }
  edge: 'start' | 'end'
  label: string
  onResize: (width: number) => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const { share, cap = Infinity } = max
  const clamp = (next: number) =>
    Math.min(cap, Math.round(window.innerWidth * share), Math.max(min, Math.round(next)))
  // Dragging the end edge right (left in a right-to-left layout) widens the panel.
  const widensRight = () => (edge === 'end') === (document.documentElement.dir !== 'rtl')

  useEffect(() => {
    if (dragging === null) return
    const move = (event: PointerEvent) => {
      const rect = panel.current?.getBoundingClientRect()
      if (!rect) return
      const next = widensRight() ? event.clientX - rect.left : rect.right - event.clientX
      setDragging(clamp(next))
    }
    const up = () => {
      onResize(dragging)
      setDragging(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `clamp` and `widensRight` read the props of this render
  }, [dragging, onResize])

  const shown = dragging ?? width
  return {
    panel,
    width: shown,
    dragging: dragging !== null,
    separator: {
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-label': label,
      'aria-valuenow': shown,
      'aria-valuemin': min,
      'aria-valuemax': clamp(Infinity),
      tabIndex: 0,
      onPointerDown: (event: ReactPointerEvent) => {
        event.preventDefault()
        setDragging(width)
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        const wider = (event.key === 'ArrowRight') === widensRight()
        const next = clamp(width + (wider ? STEP : -STEP))
        if (next !== width) onResize(next)
      },
    } as const,
  }
}
