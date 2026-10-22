import { Inbox } from 'lucide-react'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { useAiEnabled } from '@/shared/hooks/ai/useAiEnabled'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePendingCount } from '@/features/ai'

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
