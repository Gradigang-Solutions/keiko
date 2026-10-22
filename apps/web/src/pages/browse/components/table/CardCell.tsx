import type { BrowseColumn } from '@keiko/commands'
import { STRUGGLING_LAPSES } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { type CardSummary, questionOf } from '@/shared/lib/questionOf'
import { useCardStatus } from '@/shared/hooks/useCardStatus'

export function CardCell({
  card,
  column,
  active,
}: {
  card: CardSummary
  column: BrowseColumn
  active: boolean
}) {
  const format = useFormat()
  const status = useCardStatus()
  switch (column) {
    case 'front':
      return (
        <span dir="auto" className={cn('truncate', active && 'font-semibold')}>
          {questionOf(card)}
        </span>
      )
    case 'tags':
      return (
        <span className="truncate font-mono text-meta text-ink-3">
          {card.tags[0] ?? ''}
          {card.tags.length > 1 && <span className="text-ink-4"> +{card.tags.length - 1}</span>}
        </span>
      )
    case 'status': {
      const { text, tone } = status(card)
      return <span className={cn('text-ui', tone)}>{text}</span>
    }
    case 'due':
      return (
        <span className="text-ui text-ink-3">
          {card.dueInDays === null || card.state === 'new' ? '' : format.inDays(card.dueInDays)}
        </span>
      )
    case 'position':
      return (
        <span className="font-mono text-ui text-ink-3">
          {card.position === null ? '' : format.number(card.position)}
        </span>
      )
    case 'lapses':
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
    case 'deck':
      return (
        <span dir="auto" className="truncate text-ui text-ink-3">
          {card.deckName}
        </span>
      )
    case 'interval':
      return (
        <span className="font-mono text-ui text-ink-3">
          {card.state === 'new' ? '' : format.interval(card.interval)}
        </span>
      )
  }
}
