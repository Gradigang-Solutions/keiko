import { cn } from '@keiko/ui-web/lib/utils'

const sizes = { 2: 'size-2', 2.5: 'size-2.5', 3: 'size-3' }

const shapes = { square: 'rounded-swatch', round: 'rounded-full' }

export function ColorDot({
  color,
  size = 2.5,
  shape = 'round',
  className,
}: {
  color: string
  size?: 2 | 2.5 | 3
  shape?: keyof typeof shapes
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn('shrink-0', sizes[size], shapes[shape], className)}
      style={{ background: color }}
    />
  )
}
