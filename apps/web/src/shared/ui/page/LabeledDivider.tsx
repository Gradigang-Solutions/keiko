import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function LabeledDivider({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 font-mono text-caption tracking-caps text-ink-4 uppercase',
        className,
      )}
    >
      <span className="h-px flex-1 bg-line-soft" />
      {children}
      <span className="h-px flex-1 bg-line-soft" />
    </div>
  )
}
