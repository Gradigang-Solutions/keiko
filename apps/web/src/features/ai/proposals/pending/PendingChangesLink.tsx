import { Inbox } from 'lucide-react'
import { CalloutButton } from '@/components/buttons/CalloutButton'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePendingCount } from './usePendingCount'

/** The callout to Pending changes over the phone's chat list, while any wait. */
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
