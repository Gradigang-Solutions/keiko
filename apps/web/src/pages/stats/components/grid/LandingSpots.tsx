import { cn } from '@keiko/ui-web/lib/utils'
import type { Box } from '../../lib/cardFlow'

export function LandingSpots({ spots }: { spots: readonly Box[] }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      {spots.map(({ x, y, width, height }, i) => (
        <div
          key={`${x}/${y}`}
          className={cn(
            'absolute rounded-xl border-2 border-dashed transition-colors',
            i === 0 ? 'border-brand bg-brand-soft' : 'border-ink-4/50',
          )}
          style={{ width, height, insetInlineStart: x, top: y }}
        />
      ))}
    </div>
  )
}
