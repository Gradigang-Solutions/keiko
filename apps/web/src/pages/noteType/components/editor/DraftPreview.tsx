import { editedType } from '../../lib/draft'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { NoteTypePreview } from '../preview/NoteTypePreview'

export function DraftPreview() {
  const { type, edited, active, previewSide, setPreviewSide } = useNoteTypeDraft()
  return (
    <NoteTypePreview
      noteType={editedType(type, edited)}
      templateId={active.id}
      notes={type.notes}
      side={previewSide}
      onSide={setPreviewSide}
    />
  )
}
