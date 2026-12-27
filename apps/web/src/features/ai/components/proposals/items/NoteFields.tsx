import type { ItemImpact } from '../../../lib/types'
import { NoteField } from './NoteField'

export function NoteFields({ note }: { note: NonNullable<ItemImpact['note']> }) {
  const [lead = '', ...rest] = note.after
  const restIds = note.fieldIds.slice(1)
  return (
    <>
      <NoteField files={note.files} source={lead} size="lead" tone="strong" />
      {rest.map((value, i) =>
        value ? (
          <NoteField key={restIds[i]} files={note.files} source={value} size="ui" tone="muted" />
        ) : null,
      )}
    </>
  )
}
