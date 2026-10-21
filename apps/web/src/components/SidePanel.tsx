import { cn } from 'cn'
import { PanelLeft } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'

const MIN_WIDTH = 200
const MAX_WIDTH = 480
const UNPEEK_DELAY = 50
const FADE = 120

export interface Peek {
  shown: boolean
  leaving: boolean
  hold: (event: PointerEvent) => void
  release: (event: PointerEvent) => void
  hide: () => void
  rest: () => void
}

export function usePeek(): Peek {
  const [state, setState] = useState<'hidden' | 'shown' | 'leaving'>('hidden')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wake = useRef<((event: globalThis.PointerEvent) => void) | null>(null)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      if (wake.current) window.removeEventListener('pointermove', wake.current)
    },
    [],
  )
  const schedule = (run: () => void, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(run, delay)
  }
  const leave = () => {
    setState('leaving')
    schedule(() => setState('hidden'), FADE)
  }
  return {
    shown: state !== 'hidden',
    leaving: state === 'leaving',
    hold: (event) => {
      if (event.pointerType !== 'mouse' || wake.current) return
      clearTimeout(timer.current)
      setState('shown')
    },
    release: (event) => {
      if (event.pointerType === 'mouse' && state === 'shown') schedule(leave, UNPEEK_DELAY)
    },
    hide: () => {
      if (state === 'hidden') clearTimeout(timer.current)
      else leave()
    },
    // After the panel is closed, the toggle under the pointer doesn't peek until the pointer moves off it.
    rest: () => {
      clearTimeout(timer.current)
      setState('hidden')
      if (wake.current) return
      const listener = (event: globalThis.PointerEvent) => {
        if (event.target instanceof Element && event.target.closest('[data-peek-toggle]')) return
        window.removeEventListener('pointermove', listener)
        wake.current = null
      }
      wake.current = listener
      window.addEventListener('pointermove', listener)
    },
  }
}

export function SidePanelToggle({
  label,
  open = false,
  peek,
  className,
}: {
  label: string
  open?: boolean
  peek?: Peek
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
        'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-pane hover:text-ink-1',
        className,
      )}
      {...(peek && {
        'data-peek-toggle': '',
        onPointerEnter: peek.hold,
        onPointerLeave: peek.release,
      })}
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
  actions?: ReactNode
  peek?: Peek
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
    const move = (event: globalThis.PointerEvent) => {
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
        <h2 className="ms-1 min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-1">
          {title}
        </h2>
        {actions}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
    </aside>
  )
  if (peeking) return <div className={cn('relative z-30 w-0 shrink-0', className)}>{aside}</div>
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
