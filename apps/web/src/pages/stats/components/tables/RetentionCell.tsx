import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { NumberCell } from '@/shared/ui/table/NumberCell'

export function RetentionCell({ retention, goal }: { retention: number | null; goal: number }) {
  const format = useFormat()
  return (
    <NumberCell warn={retention !== null && retention < goal}>
      {retention === null ? '–' : format.percent(retention, 1)}
    </NumberCell>
  )
}
