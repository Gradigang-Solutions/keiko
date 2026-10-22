import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

const sizes = { sm: 'size-8 [&_svg]:size-4', md: 'size-9', lg: 'size-10' }

const tones = {
  muted: 'bg-pane text-ink-3',
  brand: 'bg-brand text-on-brand',
  ok: 'bg-ok-tint text-green',
  warn: 'bg-warn-tint text-amber',
}

const shapes = { square: 'rounded-lg', round: 'rounded-full' }

export function IconTile({
  icon,
  size = 'sm',
  tone = 'muted',
  shape = 'square',
  className,
}: {
  icon: ReactNode
  size?: keyof typeof sizes
  tone?: keyof typeof tones
  shape?: keyof typeof shapes
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center',
        sizes[size],
        tones[tone],
        shapes[shape],
        className,
      )}
    >
      {icon}
    </span>
  )
}
