import { CardEditorDialog } from '../editor/CardEditorDialog'
import { useBrowse } from './state/useBrowse'

export function PhoneEditor() {
  const { editing, setEditing } = useBrowse()
  return <CardEditorDialog cardId={editing} fullScreen onClose={() => setEditing(null)} />
}
