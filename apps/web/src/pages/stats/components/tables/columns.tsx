import type { StatsCard } from '@keiko/commands'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import type { Sorting } from '@/shared/hooks/useSorting'
import { NumberCell } from '@/shared/ui/table/NumberCell'

export const deckSorts = {
  deck: 'name',
  reviews: 'reviews',
  retention: 'retention',
  time: 'minutes',
  mature: 'mature',
} as const

export const topicSorts = {
  topic: 'name',
  retention: 'retention',
  again: 'again',
  mastery: 'weakest',
} as const

export function startingSort<Column extends string>(
  columns: Record<Column, string>,
  card: StatsCard,
  fallback: Sorting<NoInfer<Column>>,
): Sorting<Column> {
  const by = (Object.keys(columns) as Column[]).find((column) => columns[column] === card.sort)
  return by ? { by, descending: card.descending ?? false } : fallback
}

export function RetentionCell({ retention, goal }: { retention: number | null; goal: number }) {
  const format = useFormat()
  return (
    <NumberCell warn={retention !== null && retention < goal}>
      {retention === null ? '–' : format.percent(retention, 1)}
    </NumberCell>
  )
}
