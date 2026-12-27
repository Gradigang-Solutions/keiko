import type { StatsCard } from '@keiko/commands'
import type { Sorting } from '@/shared/hooks/useSorting'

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
