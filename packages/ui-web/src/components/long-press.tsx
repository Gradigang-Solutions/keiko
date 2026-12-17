import * as React from 'react'
import { Slot } from 'radix-ui'

const delay = 500
const slop = 10

/** Calls `onLongPress` after a still touch, and swallows the click that ends it. */
export function LongPress({
  onLongPress,
  children,
}: {
  onLongPress: () => void
  children: React.ReactNode
}) {
  const timer = React.useRef<number | undefined>(undefined)
  const start = React.useRef<{ x: number; y: number } | null>(null)
  const fired = React.useRef(false)
  const clear = () => {
    window.clearTimeout(timer.current)
    start.current = null
  }
  const fire = () => {
    clear()
    fired.current = true
    onLongPress()
  }
  return (
    <Slot.Root
      style={{ WebkitTouchCallout: 'none' }}
      onPointerDown={(event: React.PointerEvent) => {
        fired.current = false
        if (event.pointerType === 'mouse') return
        start.current = { x: event.clientX, y: event.clientY }
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(fire, delay)
      }}
      onPointerMove={(event: React.PointerEvent) => {
        const from = start.current
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > slop) clear()
      }}
      onPointerUp={clear}
      onPointerCancel={clear}
      onContextMenu={(event: React.MouseEvent) => {
        event.preventDefault()
        if (!fired.current) fire()
      }}
      onClickCapture={(event: React.MouseEvent) => {
        if (!fired.current) return
        fired.current = false
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {children}
    </Slot.Root>
  )
}
