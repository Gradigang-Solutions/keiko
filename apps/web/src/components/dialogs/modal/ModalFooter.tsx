import type { ReactNode } from 'react'
import { Button } from '@keiko/ui-web/components/button'
import { DialogFooter } from '@keiko/ui-web/components/dialog'
import { useT } from '@/lib/i18n/useT'

/** The wide create dialog's footer; on phone the sheet bar carries the actions instead. */
export function ModalFooter({
  note,
  option,
  onCancel,
  cancel,
  children,
}: {
  note: ReactNode
  option?: ReactNode
  onCancel: () => void
  cancel?: string
  children: ReactNode
}) {
  const t = useT()
  return (
    <DialogFooter className="hidden items-center gap-3 sm:flex sm:justify-start">
      <span className="text-meta text-ink-4">{note}</span>
      {option && <div className="ms-auto flex items-center">{option}</div>}
      <Button
        type="button"
        variant="ghost"
        className={option ? undefined : 'ms-auto'}
        onClick={onCancel}
      >
        {cancel ?? t('dialog.cancel')}
      </Button>
      {children}
    </DialogFooter>
  )
}
