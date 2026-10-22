import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { Confirm } from '@/components/dialogs/Confirm'
import { DueDateDialog } from '../../card/DueDateDialog'
import { NoteTypeDialog } from '../../card/NoteTypeDialog'
import type { BulkBar } from '../useBulkBar'
import { MoveDialog } from './MoveDialog'
import { RepositionDialog } from './RepositionDialog'
import { RetagDialog } from './RetagDialog'

/** The bulk dialog open on the selected cards. */
export function BulkDialogs({ bar }: { bar: BulkBar }) {
  const t = useT()
  const { bus } = useDevice()
  const { cardIds, noteIds, oneType, open, setOpen, onDone } = bar
  const close = () => setOpen(null)
  const noteType = useQuery(
    'noteType.get',
    open === 'noteType' && oneType ? { noteTypeId: oneType } : null,
  )
  return (
    <>
      <RetagDialog noteIds={noteIds} open={open === 'retag'} onClose={close} />
      <MoveDialog cardIds={cardIds} open={open === 'move'} onClose={close} />
      {open === 'noteType' && noteType && (
        <NoteTypeDialog noteIds={noteIds} from={noteType} onClose={close} />
      )}
      <DueDateDialog
        cardIds={cardIds}
        open={open === 'dueDate'}
        onOpenChange={(on) => setOpen(on ? 'dueDate' : null)}
      />
      <RepositionDialog cardIds={cardIds} open={open === 'reposition'} onClose={close} />
      <Confirm
        open={open === 'delete'}
        onOpenChange={(on) => setOpen(on ? 'delete' : null)}
        title={t('browse.deleteTitle', { count: cardIds.length })}
        body={t('browse.deleteBody')}
        action={t('browse.delete')}
        destructive
        onConfirm={() =>
          void bus
            .execute('card.delete', { cardIds }, { confirmed: true })
            .then(onDone)
            .catch((error: unknown) => reportFailure(t, error))
        }
      />
    </>
  )
}
