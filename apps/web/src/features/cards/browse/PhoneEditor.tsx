import { CardEditorDialog } from '../editor/CardEditorDialog'
import { useBrowse } from './state/useBrowse'

/** The card opened from the phone's list, in a full-screen editor. */
export function PhoneEditor() {
  const { editing, setEditing } = useBrowse()
  return <CardEditorDialog cardId={editing} fullScreen onClose={() => setEditing(null)} />
}
