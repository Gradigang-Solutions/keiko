import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { Meter } from '@/shared/ui/figures/Meter'
import { useStatsCard } from '../../hooks/useStatsCard'
import { Donut } from './Donut'

export interface Share {
  key: string
  label: string
  share: number
  value: string
  fill: string
  color: string
}

export function Shares({
  shares: all,
  total,
}: {
  shares: readonly Share[]
  total: { value: number; label: string }
}) {
  const { card } = useStatsCard()
  const shares = all.filter((share) => share.share > 0)
  const [active, setActive] = useState<string | null>(null)
  const format = useFormat()
  const shown = shares.find((share) => share.key === active)
  if (card.chart === 'donut')
    return (
      <div className="flex min-h-0 flex-1 items-center gap-3 @sm:gap-8">
        <Donut shares={shares} active={active} onActive={setActive}>
          <span className="text-lead font-semibold tabular-nums">
            {shown ? format.partOfWhole(shown.share) : format.number(total.value)}
          </span>
          <span className="max-w-4/5 truncate text-meta text-ink-4">
            {shown?.label ?? total.label}
          </span>
        </Donut>
        <Legend shares={shares} active={active} onActive={setActive} />
      </div>
    )
  if (card.chart === 'split')
    return (
      <div className="flex flex-col gap-4">
        <div
          aria-hidden
          onPointerLeave={() => setActive(null)}
          className="flex h-6 gap-0.5 overflow-hidden rounded-md bg-line-soft"
        >
          {shares.map((share) => (
            <span
              key={share.key}
              className={cn(
                'min-w-0.5 transition-opacity',
                share.fill,
                active && active !== share.key && 'opacity-40',
              )}
              style={{ flexGrow: share.share, flexBasis: 0 }}
              onPointerEnter={() => setActive(share.key)}
            />
          ))}
        </div>
        <Legend shares={shares} active={active} onActive={setActive} />
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      {shares.map((share) => (
        <div key={share.key} className="flex items-center gap-3 text-ui">
          <span className="w-18 shrink-0 truncate text-ink-2">{share.label}</span>
          <Meter
            value={share.share}
            fill={share.fill}
            height="thick"
            round="full"
            className="flex-1"
          />
          <span className="w-15 text-end font-mono text-meta text-ink-3">{share.value}</span>
        </div>
      ))}
    </div>
  )
}

function Legend({
  shares,
  active,
  onActive,
}: {
  shares: readonly Share[]
  active: string | null
  onActive: (key: string | null) => void
}) {
  return (
    <ul
      onPointerLeave={() => onActive(null)}
      className="flex max-w-60 min-w-0 flex-1 flex-col gap-1"
    >
      {shares.map((share) => (
        <li
          key={share.key}
          className={cn(
            'flex items-center gap-1.5 rounded-sm text-ui transition-colors',
            active === share.key ? 'text-ink-1' : 'text-ink-2',
          )}
          onPointerEnter={() => onActive(share.key)}
        >
          <span aria-hidden className={cn('size-2 shrink-0 rounded-xs', share.fill)} />
          <span className="min-w-0 flex-1 truncate">{share.label}</span>
          <span className="font-mono text-meta tracking-tight whitespace-nowrap text-ink-3">
            {share.value}
          </span>
        </li>
      ))}
    </ul>
  )
}
