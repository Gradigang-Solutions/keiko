import { Play } from 'lucide-react'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { NavItem } from '@/components/nav/NavItem'
import { useStartReview } from '../useStartReview'
import { useDueToday } from './useDueToday'

/** The sidebar's Review row: starts a review, with today's count. */
export function ReviewNavItem({ rail }: { rail: boolean }) {
  const t = useT()
  const format = useFormat()
  const due = useDueToday()
  const startReview = useStartReview()
  return (
    <NavItem
      run={() => void startReview({ scope: { kind: 'all' } })}
      icon={<Play />}
      rail={rail}
      label={t('shell.review')}
      {...(due !== undefined && due > 0 ? { count: format.number(due) } : {})}
    />
  )
}
