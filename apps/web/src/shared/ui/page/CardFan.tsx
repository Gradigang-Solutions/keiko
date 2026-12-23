import { cn } from '@keiko/ui-web/lib/utils'
import { logoCards } from '@keiko/tokens'
import { logoTransform, logoTurn } from '@/shared/lib/screen/logo'

const sizes = { md: 'size-14', lg: 'size-20' }

const fills = { back: 'fill-line-soft', middle: 'fill-pane', front: 'fill-surface' }

export function CardFan({ size = 'md' }: { size?: keyof typeof sizes }) {
  return (
    <svg aria-hidden viewBox="4 4 56 56" className={cn('shrink-0 stroke-ink-4/50', sizes[size])}>
      <g transform={logoTransform} strokeWidth={1}>
        {logoCards.map(({ name, top, height, angle }) => (
          <rect
            key={name}
            transform={logoTurn(angle)}
            y={top}
            width={21}
            height={height}
            rx={5}
            className={fills[name]}
          />
        ))}
      </g>
    </svg>
  )
}
