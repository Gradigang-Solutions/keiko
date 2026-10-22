import { RadioGroup } from '@keiko/ui-web/components/radio-group'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useView } from '@/shared/hooks/screen/useView'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { RadioOption } from '@/shared/ui/forms/RadioOption'

export function RepositionDialog({
  cardIds,
  open,
  onClose,
}: {
  cardIds: string[]
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const shown = useView('browse.sort')
  const [order, setOrder] = useState<'shown' | 'shuffle'>('shown')
  const submit = () =>
    bus
      .execute('card.reposition', {
        cardIds,
        sort: order === 'shuffle' ? [{ by: 'random' }] : [shown],
      })
      .then(onClose)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.repositionTitle', { count: cardIds.length })}
      description={t('browse.repositionBody')}
      submitLabel={t('browse.reposition')}
      onSubmit={() => void submit()}
      gap="4"
    >
      <RadioGroup value={order} onValueChange={(v) => setOrder(v as 'shown' | 'shuffle')}>
        <RadioOption value="shown">{t('browse.repositionShown')}</RadioOption>
        <RadioOption value="shuffle">{t('browse.repositionShuffle')}</RadioOption>
      </RadioGroup>
    </FormDialog>
  )
}
