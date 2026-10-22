import { cn } from '@keiko/ui-web/lib/utils'
import { PanelLeft } from 'lucide-react'
import { useRun } from '@/shared/hooks/device/useRun'
import type { Peek } from '@/shared/hooks/usePeek'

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
  const run = useRun()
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
      onClick={() => run('ui.sidePanel.set')}
    >
      <PanelLeft className="size-4 rtl:-scale-x-100" />
    </button>
  )
}
