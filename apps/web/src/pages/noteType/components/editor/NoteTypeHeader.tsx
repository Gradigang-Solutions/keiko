import { Button } from '@keiko/ui-web/components/button'
import { Copy, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { NameDialog } from '@/shared/ui/dialogs/NameDialog'
import { BackLink } from '@/shared/ui/page/BackLink'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { NewNoteTypeDialog } from '@/features/noteTypes'
import { useNoteTypeDraft } from '../NoteTypeDraft'

export function NoteTypeHeader() {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const { bus } = useDevice()
  const { type } = useNoteTypeDraft()
  const [dialog, setDialog] = useState<'rename' | 'duplicate' | null>(null)
  const close = () => setDialog(null)
  const backToList = () => run('nav.settings.open', { section: 'noteTypes' })
  return (
    <div className="flex flex-col gap-2.5">
      {phone ? (
        <PhoneBar back={{ label: t('settings.noteTypes'), onBack: backToList }} />
      ) : (
        <BackLink tone="quiet" label={t('settings.noteTypes')} onBack={backToList} />
      )}
      <PageHeader
        title={type.name}
        titleDir="auto"
        lead={
          type.notes === 0
            ? t('noteTypes.noNotes')
            : t('settings.notesCount', { count: type.notes })
        }
        actions={
          <>
            <IconButton
              label={t('noteTypes.rename')}
              size="lg"
              tone="normal"
              onClick={() => setDialog('rename')}
            >
              <Pencil />
            </IconButton>
            <Button variant="outline" onClick={() => setDialog('duplicate')}>
              <Copy />
              {t('noteTypes.duplicate')}
            </Button>
          </>
        }
      />
      {dialog === 'rename' && (
        <NameDialog
          title={t('noteTypes.renameTitle')}
          label={t('noteTypes.name')}
          submitLabel={t('noteTypes.save')}
          initial={type.name}
          onClose={close}
          onSubmit={(name) => bus.execute('noteType.rename', { noteTypeId: type.id, name })}
        />
      )}
      {dialog === 'duplicate' && (
        <NewNoteTypeDialog
          from={type.id}
          onClose={close}
          onMade={(noteTypeId) => run('nav.noteType.open', { noteTypeId })}
        />
      )}
    </div>
  )
}
