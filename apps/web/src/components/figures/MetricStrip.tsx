import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const paddings = {
  snug: '*:px-3 *:py-2.5',
  normal: '*:px-4 *:py-4',
}

const grids = {
  2: 'grid grid-cols-2',
  3: 'grid grid-cols-3',
  4: 'grid grid-cols-4',
  5: 'grid grid-cols-5',
}

/** Without `columns` the figures wrap, each at least 150 px wide. */
export function MetricStrip({
  columns,
  padding = 'normal',
  framed = true,
  className,
  children,
}: {
  columns?: keyof typeof grids
  padding?: keyof typeof paddings
  framed?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        '@container *:border-line-soft *:not-first:border-s',
        columns ? grids[columns] : 'flex flex-wrap *:min-w-[150px] *:flex-[1_1_150px]',
        paddings[padding],
        framed && 'rounded-xl border border-line bg-surface',
        className,
      )}
    >
      {children}
    </div>
  )
}
