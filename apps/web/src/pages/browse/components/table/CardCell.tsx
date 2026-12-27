import type { BrowseColumn } from '@keiko/commands'
import { STRUGGLING_LAPSES } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { type CardSummary, questionOf } from '@/features/cards'
import { useCardStatus } from '@/features/cards'

interface CellProps {
  card: CardSummary
  active: boolean
}

const cells: Record<BrowseColumn, (props: CellProps) => ReactNode> = {
  front: FrontCell,
  tags: TagsCell,
  status: StatusCell,
  due: DueCell,
  position: PositionCell,
  lapses: LapsesCell,
  deck: DeckCell,
  interval: IntervalCell,
}

export function CardCell({ column, ...props }: CellProps & { column: BrowseColumn }) {
  const Cell = cells[column]
  return <Cell {...props} />
}

function FrontCell({ card, active }: CellProps) {
  return (
    <span dir="auto" className={cn('truncate', active && 'font-semibold')}>
      {questionOf(card)}
    </span>
  )
}

function TagsCell({ card }: CellProps) {
  return (
    <span className="truncate font-mono text-meta text-ink-3">
      {card.tags[0] ?? ''}
      {card.tags.length > 1 && <span className="text-ink-4"> +{card.tags.length - 1}</span>}
    </span>
  )
}

function StatusCell({ card }: CellProps) {
  const { text, tone } = useCardStatus()(card)
  return <span className={cn('text-ui', tone)}>{text}</span>
}

function DueCell({ card }: CellProps) {
  const format = useFormat()
  return (
    <span className="text-ui text-ink-3">
      {card.dueInDays === null || card.state === 'new' ? '' : format.inDays(card.dueInDays)}
    </span>
  )
}

function PositionCell({ card }: CellProps) {
  const format = useFormat()
  return (
    <span className="font-mono text-ui text-ink-3">
      {card.position === null ? '' : format.number(card.position)}
    </span>
  )
}

function LapsesCell({ card }: CellProps) {
  const format = useFormat()
  return (
    <span
      className={cn(
        'font-mono text-ui',
        card.lapses >= STRUGGLING_LAPSES ? 'text-amber' : 'text-ink-3',
      )}
    >
      {format.number(card.lapses)}
    </span>
  )
}

function DeckCell({ card }: CellProps) {
  return (
    <span dir="auto" className="truncate text-ui text-ink-3">
      {card.deckName}
    </span>
  )
}

function IntervalCell({ card }: CellProps) {
  const format = useFormat()
  return (
    <span className="font-mono text-ui text-ink-3">
      {card.state === 'new' ? '' : format.interval(card.interval)}
    </span>
  )
}
