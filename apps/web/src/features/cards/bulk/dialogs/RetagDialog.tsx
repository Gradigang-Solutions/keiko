import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { TopicsInput } from '../../editor/TopicsInput'

/** Adds and removes topics on the selected cards' notes. */
export function RetagDialog({
  noteIds,
  open,
  onClose,
}: {
  noteIds: string[]
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [add, setAdd] = useState<string[]>([])
  const [remove, setRemove] = useState<string[]>([])
  const submit = () =>
    bus
      .execute('note.tags.update', { noteIds, add, remove })
      .then(() => {
        setAdd([])
        setRemove([])
        onClose()
      })
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.retagTitle')}
      description={t('browse.retagBody', { count: noteIds.length })}
      submitLabel={t('browse.retag')}
      submitDisabled={add.length === 0 && remove.length === 0}
      onSubmit={() => void submit()}
      gap="4"
    >
      <TopicsInput label={t('browse.retagAdd')} value={add} onChange={setAdd} />
      <TopicsInput label={t('browse.retagRemove')} value={remove} onChange={setRemove} />
    </FormDialog>
  )
}
