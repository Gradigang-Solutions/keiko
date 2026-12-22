import { cn } from '@keiko/ui-web/lib/utils'
import { logoCards, logoTransform, logoTurn } from '@/shared/lib/screen/logo'

const sizes = {
  sm: 'size-mark rounded-nav',
  md: 'size-8 rounded-md',
  lg: 'size-11 rounded-lg',
}

export function LogoMark({
  size = 'md',
  className,
}: {
  size?: keyof typeof sizes
  className?: string
}) {
  return (
    <span aria-hidden className={cn('block shrink-0 bg-brand', sizes[size], className)}>
      <svg viewBox="0 0 64 64" className="size-full">
        <g transform={logoTransform}>
          {logoCards.map(({ top, height, angle, opacity }) => (
            <g key={angle} transform={logoTurn(angle)}>
              <rect
                x={-1.5}
                y={top - 1.5}
                width={24}
                height={height + 3}
                rx={6.5}
                className="fill-brand"
              />
              <rect
                y={top}
                width={21}
                height={height}
                rx={5}
                opacity={opacity}
                className="fill-on-brand"
              />
            </g>
          ))}
        </g>
      </svg>
    </span>
  )
}
