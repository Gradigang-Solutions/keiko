import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const gaps = { 4: 'gap-4', 6: 'gap-6' }

/** Panels side by side, wrapping under each other when the row is too narrow. */
export function PanelRow({
  align,
  gap = 4,
  className,
  children,
}: {
  align?: 'start'
  gap?: keyof typeof gaps
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-wrap', align === 'start' && 'items-start', gaps[gap], className)}>
      {children}
    </div>
  )
}
