import { cn } from '@keiko/ui-web/lib/utils'

const heights = {
  hairline: 'h-0.5',
  thin: 'h-1',
  thick: 'h-1.5',
}

const rounds = {
  sm: 'rounded-sm',
  full: 'rounded-full',
}

/** `fill` is the bar's colour class (`bg-green`, a mastery tone's `bar`). */
export function Meter({
  value,
  fill,
  height = 'thin',
  round = 'sm',
  className,
}: {
  value: number
  fill: string
  height?: keyof typeof heights
  round?: keyof typeof rounds
  className?: string
}) {
  const share = Math.min(1, Math.max(0, value))
  return (
    <span
      aria-hidden
      className={cn(
        'block overflow-hidden bg-line-soft',
        heights[height],
        rounds[round],
        className,
      )}
    >
      <span
        className={cn('block h-full transition-[width]', fill)}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  )
}
