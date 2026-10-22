import { Inbox } from 'lucide-react'
import { LinkRow } from '@/components/rows/LinkRow'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePendingCount } from './usePendingCount'

/** More's row to Pending changes, when AI is off and its chat list isn't there to show them. */
export function PendingChangesRow() {
  const t = useT()
  const format = useFormat()
  const count = usePendingCount()
  const aiOn = useAiEnabled()
  if (aiOn || count === 0) return null
  return (
    <LinkRow
      icon={<Inbox />}
      label={t('ask.pending')}
      command={['ui.pendingChanges.open']}
      value={format.number(count)}
      valueTone="count"
    />
  )
}
