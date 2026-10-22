import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronRight } from 'lucide-react'

/** Points forward in the reading direction. */
export function ChevronForward({ className }: { className?: string }) {
  return (
    <ChevronRight
      aria-hidden
      className={cn('size-4 shrink-0 text-ink-4 rtl:-scale-x-100', className)}
    />
  )
}
