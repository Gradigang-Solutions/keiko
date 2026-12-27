import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { NameDialog } from '@/shared/ui/dialogs/NameDialog'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useNoteTypeDraft } from '../NoteTypeDraft'

export type TemplateDialogKind =
  { kind: 'addCard' } | { kind: 'renameCard' | 'removeCard'; templateId: string }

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
  const template = type.templates.find((each) => each.id === dialog.templateId)
  if (!template) return null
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
          const next = type.templates.find((each) => each.id !== template.id)
          if (next) selectTemplate(next.id)
          onClose()
        } catch (error) {
          reportFailure(t, error)
        }
      }}
    />
  )
}
