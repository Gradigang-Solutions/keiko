import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { ChevronForward } from '@/shared/ui/rows/ChevronForward'

export function FoldButton({
  open,
  onToggle,
  children,
}: {
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      className="flex min-w-0 items-center gap-1.5 text-start"
      onClick={onToggle}
    >
      <ChevronForward className={cn('transition-transform', open && 'rotate-90 rtl:rotate-90')} />
      {children}
    </button>
  )
}
