import { CardEditorDialog } from '@/features/cards'
import { useBrowse } from '../hooks/state/useBrowse'

export function PhoneEditor() {
  const { editing, setEditing } = useBrowse()
  return <CardEditorDialog cardId={editing} fullScreen onClose={() => setEditing(null)} />
}
