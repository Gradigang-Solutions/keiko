import type { ReactNode } from 'react'
import type { Share } from './Shares'

const RADIUS = 50 / Math.PI
const GAP = 0.7
const SMALLEST = 0.5

export function Donut({
  shares,
  active,
  onActive,
  children,
}: {
  shares: readonly Share[]
  active: string | null
  onActive: (key: string | null) => void
  children: ReactNode
}) {
  const parts = shares.map((share, i, all) => ({
    ...share,
    start: all.slice(0, i).reduce((sum, before) => sum + before.share * 100, 0),
    gap: all.length > 1 ? GAP : 0,
  }))
  return (
    <div className="relative size-22 shrink-0 @sm:size-35">
      <svg aria-hidden viewBox="0 0 38 38" className="size-full -rotate-90">
        <g onPointerLeave={() => onActive(null)}>
          <circle
            cx="19"
            cy="19"
            r={RADIUS}
            className="fill-none stroke-line-soft"
            strokeWidth="4"
          />
          {parts.map((part) => (
            <circle
              key={part.key}
              cx="19"
              cy="19"
              r={RADIUS}
              fill="none"
              stroke={part.color}
              strokeWidth={active === part.key ? 5 : 4}
              strokeDasharray={`${Math.max(SMALLEST, part.share * 100 - part.gap)} 100`}
              strokeDashoffset={-part.start}
              className="transition-[stroke-width]"
              style={{ pointerEvents: 'stroke' }}
              onPointerEnter={() => onActive(part.key)}
            />
          ))}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  )
}
