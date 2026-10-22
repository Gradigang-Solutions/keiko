import { Inbox } from 'lucide-react'
import { NavItem } from '@/shared/ui/nav/NavItem'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePendingCount } from '../../../hooks/usePendingCount'

export function PendingNavItem({ rail }: { rail: boolean }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const count = usePendingCount()
  if (count === 0) return null
  return (
    <NavItem
      run={() => run('ui.pendingChanges.open')}
      icon={<Inbox />}
      rail={rail}
      label={t('ask.pending')}
      title={t('ask.pending')}
      count={format.number(count)}
    >
      <span className="min-w-0 truncate text-start">{t('shell.pending')}</span>
    </NavItem>
  )
}
