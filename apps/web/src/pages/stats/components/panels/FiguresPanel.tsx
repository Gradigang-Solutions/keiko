import type { CSSProperties } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'
import { usePhone } from '@/shared/hooks/usePhone'
import { Metric } from '@/shared/ui/figures/Metric'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { useFigures } from '../../hooks/useFigures'
import { useStatsCard } from '../../hooks/useStatsCard'
import { figureColumns } from '../../lib/cardSize'
import { figureSize } from '../../lib/figureSize'

export function FiguresPanel() {
  const phone = usePhone()
  const { card, caption } = useStatsCard()
  const figures = useFigures()
  const names = card.figures ?? []
  if (!figures) return <Panel className="h-full" />
  const values = names.map((name) => figures[name].value)
  const alone = names.length === 1
  const columns = figureColumns(card)
  const note = [card.title, caption].filter(Boolean).join(' · ')
  const heading = note && !alone && (
    <p dir="auto" className="truncate px-4 pt-2 text-meta text-ink-4">
      {note}
    </p>
  )
  const cells = names.map((name, i) => {
    const { label, value, detail, tone } = figures[name]
    return (
      <Metric
        key={name}
        size={alone && phone ? 'figure' : 'fluid'}
        look={phone ? 'boxed' : 'strip'}
        className={cn(
          !phone && 'justify-center border-line-soft px-4',
          !phone && i % columns > 0 && 'border-s',
        )}
        label={alone ? (card.title ?? label) : label}
        value={value}
        detail={alone ? (caption ?? detail) : detail}
        {...(tone ? { tone } : {})}
      />
    )
  })
  if (phone)
    return (
      <div className="flex flex-col gap-2">
        {heading}
        {alone ? (
          cells
        ) : (
          <div
            className="@container"
            style={
              { '--figure-size': figureSize(values, { columns: 2, taken: 41 }) } as CSSProperties
            }
          >
            <PanelGrid cols={2} gap={3}>
              {cells}
            </PanelGrid>
          </div>
        )}
      </div>
    )
  return (
    <Panel className="flex h-full flex-col">
      {heading}
      <div
        className="@container grid min-h-0 flex-1"
        style={
          {
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            '--figure-size': figureSize(values, {
              columns,
              taken: 33,
              ...(alone ? {} : { largest: 'max(17px, 2.9cqi)' }),
            }),
          } as CSSProperties
        }
      >
        {cells}
      </div>
    </Panel>
  )
}
