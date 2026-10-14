import type { DeckColor } from '@keiko/core'
import { cn } from 'cn'

/** A deck colour as a swatch: its tint, with a dot of its ink. */
export function Swatch({ color, className }: { color: DeckColor; className?: string }) {
  return (
    <span
      className={cn('flex size-6 items-center justify-center rounded-md', className)}
      style={{ background: `var(--deck-${color}-tint)` }}
    >
      <span className="size-2 rounded-full" style={{ background: `var(--deck-${color}-ink)` }} />
    </span>
  )
}
