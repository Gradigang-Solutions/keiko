import { cn } from 'cn'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'

/** The narrowest a side panel gets, and the widest (never more than 40% of the window). */
const MIN_WIDTH = 200
const MAX_WIDTH = 480

/**
 * A side panel at a screen's start (the topic tree, Ask AI's chats), resized by dragging its end
 * edge: it follows the pointer, and where it's let go is stored (`ui.sidePanel.resize`, kept by
 * the screen showing it). Its content scrolls inside it, so the edge stays in place.
 */
export function ResizablePanel({
  width,
  label,
  className,
  children,
}: {
  width: number
  /** What the edge is called: "Resize the tree". */
  label: string
  className?: string
  children: ReactNode
}) {
  const { bus } = useDevice()
  const [dragging, setDragging] = useState<number | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (dragging === null) return
    const rtl = document.documentElement.dir === 'rtl'
    const move = (event: PointerEvent) => {
      const rect = panel.current?.getBoundingClientRect()
      if (!rect) return
      const next = rtl ? rect.right - event.clientX : event.clientX - rect.left
      const max = Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.4))
      setDragging(Math.min(max, Math.max(MIN_WIDTH, Math.round(next))))
    }
    const up = () => {
      void bus.execute('ui.sidePanel.resize', { width: dragging }).catch(console.error)
      setDragging(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [dragging, bus])
  return (
    <div
      ref={panel}
      className={cn('relative shrink-0', className)}
      style={{ width: dragging ?? width }}
    >
      {children}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        className={cn(
          'absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize hover:bg-brand/20',
          dragging !== null && 'bg-brand/20',
        )}
        onPointerDown={(event) => {
          event.preventDefault()
          setDragging(width)
        }}
      />
    </div>
  )
}
