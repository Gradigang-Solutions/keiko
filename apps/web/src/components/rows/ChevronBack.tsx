import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronLeft } from 'lucide-react'

export function ChevronBack({ className }: { className?: string }) {
  return (
    <ChevronLeft
      aria-hidden
      className={cn('size-4 shrink-0 text-ink-4 rtl:-scale-x-100', className)}
    />
  )
}
