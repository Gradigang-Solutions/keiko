import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { FieldDialog, type FieldDialogKind } from './FieldDialog'
import { FieldRow } from './FieldRow'

/** The note type's fields, in order, and Add field. */
export function FieldsSection() {
  const t = useT()
  const { type } = useNoteTypeDraft()
  const [dialog, setDialog] = useState<FieldDialogKind | null>(null)
  return (
    <>
      <SettingsGroup title={t('noteTypes.fields')} caption={t('noteTypes.fieldsCaption')}>
        {type.fields.map((field, index) => (
          <FieldRow
            key={field.id}
            field={field.name}
            index={index}
            onRename={() => setDialog({ kind: 'renameField', field: field.name })}
            onRemove={() => setDialog({ kind: 'removeField', field: field.name })}
          />
        ))}
        <button
          type="button"
          className="flex w-full items-center gap-2 px-4 py-3 text-body text-brand-text hover:bg-pane sm:px-5"
          onClick={() => setDialog({ kind: 'addField' })}
        >
          <Plus className="size-4" />
          {t('noteTypes.addField')}
        </button>
      </SettingsGroup>
      {dialog && (
        <FieldDialog noteTypeId={type.id} dialog={dialog} onClose={() => setDialog(null)} />
      )}
    </>
  )
}
