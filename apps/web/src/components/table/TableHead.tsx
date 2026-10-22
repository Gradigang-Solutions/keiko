import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function TableHead({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <thead
      className={cn(
        'sticky top-0 border-b border-line-soft bg-surface text-caption text-ink-4',
        className,
      )}
    >
      {children}
    </thead>
  )
}
