import { cn } from 'cn'
import { PanelLeft } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'

const MIN_WIDTH = 200
const MAX_WIDTH = 480

export function SidePanelToggle({
  label,
  open = false,
  className,
}: {
  label: string
  open?: boolean
  className?: string
}) {
  const { bus } = useDevice()
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={open}
      title={label}
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-pane hover:text-ink-1',
        className,
      )}
      onClick={() => void bus.execute('ui.sidePanel.set').catch(console.error)}
    >
      <PanelLeft className="size-4 rtl:-scale-x-100" />
    </button>
  )
}

export function SidePanel({
  open,
  width,
  title,
  toggleLabel,
  resizeLabel,
  actions,
  overlay = false,
  toggleInPage = false,
  className,
  children,
}: {
  open: boolean
  width: number
  title: string
  toggleLabel: string
  resizeLabel: string
  actions?: ReactNode
  overlay?: boolean
  toggleInPage?: boolean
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

  useEffect(() => {
    if (!overlay || !open) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape')
        void bus.execute('ui.sidePanel.set', { open: false }).catch(console.error)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [overlay, open, bus])

  if (!open)
    return toggleInPage ? null : (
      <div className="relative z-20 w-0 shrink-0">
        <SidePanelToggle
          label={toggleLabel}
          className="absolute start-3 top-3 border border-line bg-surface shadow-sm"
        />
      </div>
    )
  const aside = (
    <aside
      className={cn(
        'flex h-full flex-col border-e border-line-soft',
        overlay
          ? 'absolute inset-y-0 start-0 animate-in bg-surface shadow-lg duration-200 ease-out fade-in slide-in-from-start-4'
          : 'bg-pane/60',
      )}
      {...(overlay && { style: { width } })}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 ps-4 pe-2">
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-1">{title}</h2>
        {actions}
        <SidePanelToggle label={toggleLabel} open />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
    </aside>
  )
  if (overlay) return <div className={cn('relative z-30 w-0 shrink-0', className)}>{aside}</div>
  return (
    <div
      ref={panel}
      className={cn('relative shrink-0', className)}
      style={{ width: dragging ?? width }}
    >
      {aside}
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
