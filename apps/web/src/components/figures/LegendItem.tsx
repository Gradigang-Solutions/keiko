import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** `swatch` is the colour class of the part it names (`bg-amber`, `bg-(--series-1)`). */
export function LegendItem({
  swatch,
  label,
  value,
  className,
}: {
  swatch: string
  label: ReactNode
  value: ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-xs', swatch)} />
      {label}
      <b className="font-mono font-medium text-ink-1">{value}</b>
    </span>
  )
}
