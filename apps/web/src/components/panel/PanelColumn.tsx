import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const gaps = { 3: 'gap-3', 4: 'gap-4', 8: 'gap-8' }

/** One column of a `PanelRow`: it grows by `grow` from `basis` px, and with `min` never shrinks below it. */
export function PanelColumn({
  grow = 1,
  basis,
  min = false,
  gap,
  className,
  children,
}: {
  grow?: 1 | 2
  basis: number
  min?: boolean
  gap?: keyof typeof gaps
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn('flex min-w-0 flex-col', gap && gaps[gap], className)}
      style={{ flex: `${grow} 1 ${basis}px`, ...(min ? { minWidth: basis } : {}) }}
    >
      {children}
    </div>
  )
}
