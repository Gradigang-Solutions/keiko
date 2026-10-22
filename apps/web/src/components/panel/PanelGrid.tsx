import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const columns = {
  always: { 2: 'grid-cols-2', 3: 'grid-cols-3' },
  sm: { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' },
  lg: { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3' },
}
const gaps = { 3: 'gap-3', 4: 'gap-4', 5: 'gap-5' }

/** Panels in equal columns; with `at`, one column below that width. */
export function PanelGrid({
  cols,
  at,
  gap = 4,
  className,
  children,
}: {
  cols: 2 | 3
  at?: 'sm' | 'lg'
  gap?: keyof typeof gaps
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('grid', columns[at ?? 'always'][cols], gaps[gap], className)}>
      {children}
    </div>
  )
}
