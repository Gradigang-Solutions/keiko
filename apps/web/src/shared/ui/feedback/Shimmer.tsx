import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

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
