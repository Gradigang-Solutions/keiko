import { cn } from '@keiko/ui-web/lib/utils'
import { logoCards, logoTransform, logoTurn } from '@/shared/lib/screen/logo'

const sizes = {
  sm: 'size-mark rounded-nav',
  md: 'size-8 rounded-md',
  lg: 'size-11 rounded-lg',
}

const fills = { back: 'fill-logo-back', middle: 'fill-logo-middle', front: 'fill-logo-front' }

export function LogoMark({
  size = 'md',
  className,
}: {
  size?: keyof typeof sizes
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'block shrink-0 bg-logo-tile inset-ring inset-ring-logo-edge',
        sizes[size],
        className,
      )}
    >
      <svg viewBox="0 0 64 64" className="size-full">
        <g transform={logoTransform}>
          {logoCards.map(({ name, top, height, angle }) => (
            <g key={name} transform={logoTurn(angle)}>
              <rect
                x={-1.5}
                y={top - 1.5}
                width={24}
                height={height + 3}
                rx={6.5}
                className="fill-logo-tile"
              />
              <rect y={top} width={21} height={height} rx={5} className={fills[name]} />
            </g>
          ))}
        </g>
      </svg>
    </span>
  )
}
