import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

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
        row ? 'pb-safe' : 'flex-col',
        className,
      )}
    >
      {children}
    </div>
  )
}
