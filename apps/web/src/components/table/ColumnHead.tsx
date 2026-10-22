import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** `columns` is the CSS grid template the list's rows share. */
export function ColumnHead({
  columns,
  role,
  className,
  children,
}: {
  columns: string
  role?: 'row'
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role={role}
      className={cn(
        'grid h-10 shrink-0 items-center gap-3 border-b border-line-soft px-4 text-caption font-medium tracking-column text-ink-4',
        className,
      )}
      style={{ gridTemplateColumns: columns }}
    >
      {children}
    </div>
  )
}
