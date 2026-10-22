import type { QueryMap } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { Copy } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { useNoteTypeName } from '@/lib/i18n/useNoteTypeName'
import { usePhone } from '@/lib/screen/usePhone'
import { Pill } from '@/components/controls/Pill'
import { ItemRow } from '@/components/rows/ItemRow'

export type NoteTypeListRow = QueryMap['noteType.list']['result'][number]

/** One note type: a built-in one offers Duplicate, the user's own opens its editor. */
export function NoteTypeRow({
  type,
  onDuplicate,
}: {
  type: NoteTypeListRow
  onDuplicate: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const typeName = useNoteTypeName()
  const meta = metaLine([
    t('noteTypes.fieldCount', { count: type.fields.length }),
    type.kind === 'cloze'
      ? t('noteTypes.clozeCards')
      : t('noteTypes.cardCount', { count: type.templates.length }),
    type.notes === 0 ? t('noteTypes.noNotes') : t('settings.notesCount', { count: type.notes }),
  ])
  if (type.builtIn)
    return (
      <ItemRow
        title={typeName(type)}
        badge={
          !phone && (
            <Pill caps radius="md">
              {t('settings.builtIn')}
            </Pill>
          )
        }
        meta={meta}
        end={
          <Button variant="outline" size="sm" onClick={onDuplicate}>
            <Copy />
            {t('noteTypes.duplicate')}
          </Button>
        }
      />
    )
  return (
    <ItemRow
      title={type.name}
      badge={
        type.imported && <span className="text-meta text-ink-4">{t('noteTypes.fromAnki')}</span>
      }
      meta={meta}
      chevron
      onClick={() => run('nav.noteType.open', { noteTypeId: type.id })}
    />
  )
}
