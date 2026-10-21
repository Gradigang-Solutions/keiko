import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { Label } from '@keiko/ui-web/components/label'
import { addDays } from '@keiko/core'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('review.dueDateTitle')}</DialogTitle>
          <DialogDescription>{t('review.dueDateBody')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
          className="flex flex-col gap-2"
        >
          <Label htmlFor="due-day">{t('review.dueDateDay')}</Label>
          <Input
            id="due-day"
            type="date"
            min={today}
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
          <DialogFooter className="mt-2">
            <Button type="submit">{t('review.dueDateSet')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
