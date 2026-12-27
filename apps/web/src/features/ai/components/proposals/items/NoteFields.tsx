import type { ItemImpact } from '../../../lib/types'
import { NoteField } from './NoteField'

export function NoteFields({ note }: { note: NonNullable<ItemImpact['note']> }) {
  const [lead = '', ...rest] = note.after
  return (
    <>
      <NoteField files={note.files} source={lead} size="lead" tone="strong" />
      {rest.map((value, i) =>
        value ? (
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key -- a note's fields never reorder
          <NoteField key={i} files={note.files} source={value} size="ui" tone="muted" />
        ) : null,
      )}
    </>
  )
}
