import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

export function LauncherHeading({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'px-3 pt-3 pb-1.5 text-caption font-medium tracking-caps text-ink-4 uppercase',
        className,
      )}
    >
      {children}
    </div>
  )
}
