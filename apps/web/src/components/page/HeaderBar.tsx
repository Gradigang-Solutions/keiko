import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const edges = {
  top: { bar: 'h-12', border: 'border-b border-line-soft' },
  bottom: { bar: 'h-14', border: 'border-t border-line-soft' },
}

export function HeaderBar({
  edge = 'top',
  border = false,
  sticky = false,
  className,
  children,
}: {
  edge?: keyof typeof edges
  border?: boolean
  sticky?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-2 px-4',
        edges[edge].bar,
        border && edges[edge].border,
        sticky && 'sticky top-0 z-10 bg-paper',
        className,
      )}
    >
      {children}
    </div>
  )
}
