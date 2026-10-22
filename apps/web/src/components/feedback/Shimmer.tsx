import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** Text that shimmers while the AI works on it (`shimmer.css`). */
export function Shimmer({
  active = true,
  className,
  children,
}: {
  active?: boolean
  className?: string
  children: ReactNode
}) {
  return <span className={cn(active && 'ai-shimmer', className)}>{children}</span>
}
