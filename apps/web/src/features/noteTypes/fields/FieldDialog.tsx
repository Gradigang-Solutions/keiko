import { Confirm } from '@/components/dialogs/Confirm'
import { NameDialog } from '@/components/dialogs/NameDialog'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

export type FieldDialogKind =
  { kind: 'addField' } | { kind: 'renameField' | 'removeField'; field: string }

/** Add a field to the note type, rename one, or remove one. */
export function FieldDialog({
  noteTypeId,
  dialog,
  onClose,
}: {
  noteTypeId: string
  dialog: FieldDialogKind
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  if (dialog.kind === 'addField')
    return (
      <NameDialog
        title={t('noteTypes.addField')}
        label={t('noteTypes.fieldName')}
        submitLabel={t('noteTypes.save')}
        initial=""
        onClose={onClose}
        onSubmit={(name) => bus.execute('noteType.field.add', { noteTypeId, name })}
      />
    )
  const { field } = dialog
  if (dialog.kind === 'renameField')
    return (
      <NameDialog
        title={t('noteTypes.renameField')}
        description={t('noteTypes.renameFieldBody')}
        label={t('noteTypes.fieldName')}
        submitLabel={t('noteTypes.save')}
        initial={field}
        onClose={onClose}
        onSubmit={(name) => bus.execute('noteType.field.rename', { noteTypeId, field, name })}
      />
    )
  return (
    <Confirm
      title={t('noteTypes.removeFieldTitle', { name: field })}
      body={t('noteTypes.removeFieldBody')}
      action={t('noteTypes.removeField')}
      onOpenChange={(open) => !open && onClose()}
      destructive
      stay
      onConfirm={async () => {
        try {
          await bus.execute('noteType.field.remove', { noteTypeId, field }, { confirmed: true })
          onClose()
        } catch (error) {
          reportFailure(t, error)
        }
      }}
    />
  )
}
