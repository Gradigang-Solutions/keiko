import { cn } from '@keiko/ui-web/lib/utils'
import { logoCards } from '@keiko/tokens'
import { logoTransform, logoTurn } from '@/shared/lib/screen/logo'

const sizes = {
  sm: 'size-mark rounded-nav',
  md: 'size-8 rounded-md',
  lg: 'size-11 rounded-lg',
}

const fills = { back: 'fill-logo-back', middle: 'fill-logo-middle', front: 'fill-logo-front' }

const move =
  'origin-[16px_30px] transition-[rotate,translate] duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)] motion-reduce:transition-none'

const motions = {
  gather: {
    fan: 'group-hover:translate-x-[2.5px] group-focus-visible:translate-x-[2.5px]',
    back: 'group-hover:-rotate-23 group-focus-visible:-rotate-23',
    middle: 'group-hover:-rotate-8 group-focus-visible:-rotate-8',
    front: 'group-hover:rotate-5 group-focus-visible:rotate-5',
  },
  spread: {
    fan: 'group-hover:translate-x-[-0.5px] group-focus-visible:translate-x-[-0.5px]',
    back: 'group-hover:rotate-10 group-focus-visible:rotate-10',
    middle: 'group-hover:rotate-1 group-focus-visible:rotate-1',
    front: 'group-hover:-rotate-12 group-focus-visible:-rotate-12',
  },
  seal: {
    fan: 'translate-x-[2.5px]',
    back: 'logo-seal-back',
    middle: 'logo-seal-middle',
    front: 'logo-seal-front',
  },
}

export function LogoMark({
  size = 'md',
  motion,
  className,
}: {
  size?: keyof typeof sizes
  motion?: keyof typeof motions
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'block shrink-0 bg-logo-tile inset-ring inset-ring-logo-edge',
        sizes[size],
        motion === 'seal' && 'logo-seal',
        className,
      )}
    >
      <svg viewBox="0 0 64 64" className="size-full">
        <g transform={logoTransform}>
          <g className={cn(motion && [move, motions[motion].fan])}>
            {logoCards.map(({ name, top, height, angle }) => (
              <g key={name} className={cn(motion && [move, motions[motion][name]])}>
                <g transform={logoTurn(angle)}>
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
              </g>
            ))}
          </g>
        </g>
      </svg>
    </span>
  )
}
