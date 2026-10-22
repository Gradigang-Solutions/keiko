import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

/** `end` pushes it, and the hints after it, to the strip's end. */
export function KeyHint({
  keys,
  end = false,
  children,
}: {
  keys?: ReactNode
  end?: boolean
  children: ReactNode
}) {
  return (
    <span className={cn('flex items-center gap-1.5', end && 'ms-auto')}>
      {keys}
      {children}
    </span>
  )
}
