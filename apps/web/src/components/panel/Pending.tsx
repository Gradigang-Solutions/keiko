import { cn } from '@keiko/ui-web/lib/utils'

/** Holds a block's place, `height` px tall, until its data arrives. */
export function Pending({ height, framed = false }: { height: number; framed?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(framed && 'rounded-xl border border-line bg-surface')}
      style={{ height }}
    />
  )
}
