import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect, type ReactNode } from 'react'
import { ResizeHandle } from './ResizeHandle'
import { SidePanelToggle } from './SidePanelToggle'
import type { Peek } from '@/shared/hooks/usePeek'
import { useResize } from '@/shared/hooks/useResize'

const MIN_WIDTH = 200
const MAX_WIDTH = 480

export function SidePanel({
  open,
  width,
  title,
  toggleLabel,
  resizeLabel,
  onResize,
  actions,
  peek,
  toggleInPage = false,
  className,
  children,
}: {
  open: boolean
  width: number
  title: string
  toggleLabel: string
  resizeLabel: string
  onResize: (width: number) => void
  actions?: ReactNode
  peek?: Peek
  toggleInPage?: boolean
  className?: string
  children: ReactNode
}) {
  const resize = useResize({
    width,
    min: MIN_WIDTH,
    max: { share: 0.4, cap: MAX_WIDTH },
    edge: 'end',
    label: resizeLabel,
    onResize,
  })

  const peeking = !open && peek?.shown === true
  useEffect(() => {
    if (!peeking) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') peek?.hide()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [peeking, peek])

  if (!open && !peeking)
    return toggleInPage ? null : (
      <div className="relative z-20 w-0 shrink-0">
        <SidePanelToggle
          label={toggleLabel}
          className="absolute start-2 top-2 border border-line bg-surface shadow-sm"
        />
      </div>
    )
  const aside = (
    <aside
      className={cn(
        'flex h-full flex-col border-e border-line-soft',
        peeking
          ? 'absolute inset-y-0 start-0 bg-[color-mix(in_srgb,var(--color-pane)_60%,var(--color-paper))] shadow-lg duration-120'
          : 'bg-pane/60',
        peeking &&
          (peek?.leaving ? 'animate-out fade-out fill-mode-forwards' : 'animate-in fade-in'),
      )}
      {...(peeking &&
        peek && {
          style: { width },
          onPointerEnter: peek.hold,
          onPointerLeave: peek.release,
        })}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 px-2">
        <SidePanelToggle label={toggleLabel} open={open} />
        <h2 className="ms-1 min-w-0 flex-1 truncate text-body font-semibold text-ink-1">{title}</h2>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
    </aside>
  )
  if (peeking) return <div className={cn('relative z-30 w-0 shrink-0', className)}>{aside}</div>
  return (
    <div
      ref={resize.panel}
      className={cn('relative shrink-0', className)}
      style={{ width: resize.width }}
    >
      {aside}
      <ResizeHandle resize={resize} edge="end" />
    </div>
  )
}
