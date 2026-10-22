import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** The whole viewport on paper, clear of the device's notches. */
export function FullScreen({
  row = false,
  className,
  children,
}: {
  row?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex h-dvh overflow-hidden bg-paper px-safe pt-safe',
        !row && 'flex-col',
        className,
      )}
    >
      {children}
    </div>
  )
}
