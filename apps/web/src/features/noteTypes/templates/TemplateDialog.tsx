import { Confirm } from '@/components/dialogs/Confirm'
import { NameDialog } from '@/components/dialogs/NameDialog'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useNoteTypeDraft } from '../NoteTypeDraft'

export type TemplateDialogKind =
  { kind: 'addCard' } | { kind: 'renameCard' | 'removeCard'; templateId: string }

/** Add a card to the note type, rename one, or remove one. */
export function TemplateDialog({
  dialog,
  onClose,
}: {
  dialog: TemplateDialogKind
  onClose: () => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const { type, selectTemplate } = useNoteTypeDraft()
  const noteTypeId = type.id
  if (dialog.kind === 'addCard')
    return (
      <NameDialog
        title={t('noteTypes.addCardTitle')}
        description={t('noteTypes.addCardBody')}
        label={t('noteTypes.cardName')}
        submitLabel={t('noteTypes.save')}
        initial=""
        onClose={onClose}
        onSubmit={async (name) => {
          const first = type.templates[0]!
          await bus.execute('noteType.template.add', {
            noteTypeId,
            name,
            front: first.front,
            back: first.back,
          })
          const made = (await bus.query('noteType.get', { noteTypeId })).templates.find(
            (template) => template.name === name,
          )
          if (made) selectTemplate(made.id)
        }}
      />
    )
  const template = type.templates.find((each) => each.id === dialog.templateId)!
  if (dialog.kind === 'renameCard')
    return (
      <NameDialog
        title={t('noteTypes.renameCard')}
        label={t('noteTypes.cardName')}
        submitLabel={t('noteTypes.save')}
        initial={template.name}
        onClose={onClose}
        onSubmit={(name) =>
          bus.execute('noteType.update', {
            noteTypeId,
            templates: [{ template: template.name, name }],
          })
        }
      />
    )
  const count = type.cards[template.id] ?? 0
  return (
    <Confirm
      title={t('noteTypes.removeCardTitle', { name: template.name })}
      body={t('noteTypes.removeCardBody', { count, shown: format.number(count) })}
      action={t('noteTypes.removeCard')}
      onOpenChange={(open) => !open && onClose()}
      destructive
      stay
      onConfirm={async () => {
        try {
          await bus.execute(
            'noteType.template.remove',
            { noteTypeId, template: template.name },
            { confirmed: true },
          )
          selectTemplate(type.templates.find((each) => each.id !== template.id)!.id)
          onClose()
        } catch (error) {
          reportFailure(t, error)
        }
      }}
    />
  )
}
