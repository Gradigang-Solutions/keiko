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
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'

const pad = (n: number) => String(n).padStart(2, '0')

/** A local date as `YYYY-MM-DD`, `days` from today. */
function localDay(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Set due date: the cards become review cards due on the day chosen (today or later). */
export function DueDateDialog({
  cardIds,
  open,
  onOpenChange,
  undoScope,
}: {
  cardIds: readonly string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Where its undo step belongs (Review's session), when not everywhere. */
  undoScope?: string
}) {
  const t = useT()
  const { bus } = useDevice()
  const [day, setDay] = useState(() => localDay(1))
  useEffect(() => {
    if (open) setDay(localDay(1))
  }, [open])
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
            min={localDay(0)}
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
