import { cn } from 'cn'
import { PanelLeft } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'

/** The narrowest a side panel gets, and the widest (never more than 40% of the window). */
const MIN_WIDTH = 200
const MAX_WIDTH = 480

/**
 * A side panel at a screen's start (the topic tree, Ask AI's chats): the page's title and the
 * panel's toggle on top, its content scrolling below, its end edge dragged to resize it. Closed,
 * only the toggle shows, floating over the page's top-start corner and scrolling with it; the page
 * keeps its place. The screen keeps whether it's open and how wide (`ui.sidePanel.set`,
 * `ui.sidePanel.resize`).
 */
export function SidePanel({
  open,
  width,
  title,
  toggleLabel,
  resizeLabel,
  actions,
  wideOnly = false,
  className,
  children,
}: {
  open: boolean
  width: number
  title: string
  /** The toggle's name: "Show the topic tree". */
  toggleLabel: string
  /** The edge's name: "Resize the topic tree". */
  resizeLabel: string
  /** Beside the toggle: the panel's own buttons. */
  actions?: ReactNode
  /** Only on wide windows (`lg`), toggle included. */
  wideOnly?: boolean
  /** The panel's placement in the screen (sticky, full height…). */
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

  const toggle = (floating: boolean) => (
    <button
      type="button"
      aria-label={toggleLabel}
      aria-pressed={open}
      title={toggleLabel}
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md text-ink-3 hover:bg-pane hover:text-ink-1',
        floating && 'absolute start-3 top-3 border border-line bg-surface shadow-sm',
      )}
      onClick={() => void bus.execute('ui.sidePanel.set').catch(console.error)}
    >
      <PanelLeft className="size-4 rtl:-scale-x-100" />
    </button>
  )

  if (!open)
    return (
      <div className={cn('relative z-20 w-0 shrink-0', wideOnly && 'max-lg:hidden')}>
        {toggle(true)}
      </div>
    )
  return (
    <div
      ref={panel}
      className={cn('relative shrink-0', wideOnly && 'max-lg:hidden', className)}
      style={{ width: dragging ?? width }}
    >
      <aside className="flex h-full flex-col border-e border-line-soft bg-pane/60">
        <div className="flex h-12 shrink-0 items-center gap-1 ps-4 pe-2">
          <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-1">
            {title}
          </h2>
          {actions}
          {toggle(false)}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
      </aside>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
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
