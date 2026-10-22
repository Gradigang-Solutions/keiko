import { Inbox } from 'lucide-react'
import { CalloutButton } from '@/shared/ui/buttons/CalloutButton'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePendingCount } from '@/features/ai'

export function PendingChangesLink() {
  const t = useT()
  const run = useRun()
  const count = usePendingCount()
  if (count === 0) return null
  return (
    <CalloutButton
      dense
      icon={<Inbox />}
      title={t('ask.pendingCount', { count })}
      onClick={() => run('ui.pendingChanges.open')}
    />
  )
}
