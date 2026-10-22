import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

/** `compact` is the phone's: lower, with no line under it. */
export function LauncherBar({
  compact = false,
  children,
}: {
  compact?: boolean
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-3 px-5',
        compact ? 'h-14' : 'h-[58px] border-b border-line-soft',
      )}
    >
      {children}
    </div>
  )
}
