import { GripVertical, Pencil, Trash2 } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { IconButton } from '@/components/buttons/IconButton'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { fieldUses } from './fieldUses'

const DRAG_TYPE = 'text/x-keiko-field'

/** One field: where it shows, rename and remove; dragged onto another to move it there. */
export function FieldRow({
  field,
  index,
  onRename,
  onRemove,
}: {
  field: string
  index: number
  onRename: () => void
  onRemove: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const { type } = useNoteTypeDraft()
  const uses = fieldUses(type.templates, field)
  const shownOn =
    uses.length > 0
      ? t('noteTypes.shownOn', {
          places: uses
            .map(({ card, side }) =>
              t('noteTypes.place', {
                card,
                side: t(side === 'front' ? 'noteTypes.frontLower' : 'noteTypes.backLower'),
              }),
            )
            .join(', '),
        })
      : t('noteTypes.shownNowhere')
  return (
    <div
      draggable={!phone}
      className="flex items-center gap-2.5 border-b border-line-soft py-2.5 ps-3 pe-3 last:border-b-0 sm:pe-4"
      onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, field)}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault()
      }}
      onDrop={(event) => {
        const name = event.dataTransfer.getData(DRAG_TYPE)
        if (!name || name === field) return
        event.preventDefault()
        run('noteType.field.move', { noteTypeId: type.id, field: name, index })
      }}
    >
      {!phone && <GripVertical className="size-4 shrink-0 cursor-grab text-muted" />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span dir="auto" className="text-body font-medium">
          {field}
        </span>
        <span className="text-meta text-ink-4">{shownOn}</span>
      </span>
      <IconButton label={t('noteTypes.renameField')} size="lg" tone="normal" onClick={onRename}>
        <Pencil />
      </IconButton>
      <IconButton
        label={t('noteTypes.removeField')}
        size="lg"
        tone="normal"
        {...(uses.length > 0 ? { title: t('noteTypes.fieldInUse') } : {})}
        disabled={uses.length > 0 || type.fields.length === 1}
        onClick={onRemove}
      >
        <Trash2 />
      </IconButton>
    </div>
  )
}
