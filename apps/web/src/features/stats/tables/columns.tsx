import { useFormat } from '@/lib/i18n/useFormat'
import { NumberCell } from '@/components/table/NumberCell'

export const TABLE_HEIGHT = 480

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

/** Retention in a table row, amber below the goal. */
export function RetentionCell({ retention, goal }: { retention: number | null; goal: number }) {
  const format = useFormat()
  return (
    <NumberCell warn={retention !== null && retention < goal}>
      {retention === null ? '–' : format.percent(retention, 1)}
    </NumberCell>
  )
}
