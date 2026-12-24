import { useT } from '@/shared/hooks/i18n/useT'
import type { ItemImpact } from '../../../lib/types'
import { NoteField } from './NoteField'

export function NoteChanges({ note }: { note: NonNullable<ItemImpact['note']> }) {
  const t = useT()
  const [subject = ''] = note.after
  const shown = note.changed.some(({ after }) => after === subject)
  return (
    <div className="flex flex-col gap-2.5">
      {subject && !shown && (
        <NoteField files={note.files} source={subject} size="ui" tone="muted" />
      )}
      {note.changed.map(({ name, before, after }) => (
        <div key={name} className="flex flex-col gap-1">
          <span dir="auto" className="text-meta text-ink-4">
            {name}
          </span>
          {before && <NoteField files={note.files} source={before} size="ui" tone="struck" />}
          {after && <NoteField files={note.files} source={after} size="lead" tone="strong" />}
        </div>
      ))}
      {note.cardsRemoved > 0 && (
        <span className="text-ui text-red">
          {t('ask.note.removesCards', { count: note.cardsRemoved })}
        </span>
      )}
    </div>
  )
}
