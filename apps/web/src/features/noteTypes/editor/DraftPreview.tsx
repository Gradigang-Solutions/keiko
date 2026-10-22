import { editedType } from '../draft'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { NoteTypePreview } from '../preview/NoteTypePreview'

/** The preview of the note type as edited, unsaved templates included. */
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
