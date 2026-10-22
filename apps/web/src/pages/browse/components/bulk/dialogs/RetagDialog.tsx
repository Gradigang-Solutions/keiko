import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { TopicsInput } from '@/features/cards'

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
