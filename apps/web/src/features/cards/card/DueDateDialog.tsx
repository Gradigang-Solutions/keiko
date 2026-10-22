import { Input } from '@keiko/ui-web/components/input'
import { addDays } from '@keiko/core'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { FormField } from '@/components/forms/FormField'

export function DueDateDialog({
  cardIds,
  open,
  onOpenChange,
  undoScope,
}: {
  cardIds: readonly string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  undoScope?: string
}) {
  const t = useT()
  const { bus } = useDevice()
  const today = useQuery('review.today.get', open ? undefined : null)?.day
  const [day, setDay] = useState('')
  useEffect(() => {
    if (open && today) setDay(addDays(today, 1))
  }, [open, today])
  const submit = () => {
    if (!day) return
    bus
      .execute('card.dueDate.set', { cardIds: [...cardIds], day }, undoScope ? { undoScope } : {})
      .then(() => onOpenChange(false))
      .catch((error: unknown) => reportFailure(t, error))
  }
  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('review.dueDateTitle')}
      description={t('review.dueDateBody')}
      width="sm"
      submitLabel={t('review.dueDateSet')}
      onSubmit={submit}
    >
      <FormField label={t('review.dueDateDay')} htmlFor="due-day">
        <Input
          id="due-day"
          type="date"
          min={today}
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </FormField>
    </FormDialog>
  )
}
