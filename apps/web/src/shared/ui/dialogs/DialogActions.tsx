import { Button } from '@keiko/ui-web/components/button'
import { DialogFooter } from '@keiko/ui-web/components/dialog'
import { useT } from '@/shared/hooks/i18n/useT'

export function DialogActions({
  onCancel,
  cancel,
  action,
  disabled = false,
  submit = false,
  onAction,
  className,
}: {
  onCancel: () => void
  cancel?: string
  action: string
  disabled?: boolean
  submit?: boolean
  onAction?: () => void
  className?: string
}) {
  const t = useT()
  return (
    <DialogFooter className={className}>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {cancel ?? t('dialog.cancel')}
      </Button>
      <Button type={submit ? 'submit' : 'button'} disabled={disabled} onClick={onAction}>
        {action}
      </Button>
    </DialogFooter>
  )
}
