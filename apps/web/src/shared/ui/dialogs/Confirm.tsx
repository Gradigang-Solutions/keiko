import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import type { ReactNode } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'

/**
 * Asks before an action. `stay` keeps it open after the action (the caller closes it, as when a
 * progress shows in `children`); while `busy` it can't be cancelled.
 */
export function Confirm({
  open = true,
  onOpenChange,
  title,
  body,
  action,
  destructive = false,
  cancel,
  disabled = false,
  busy = false,
  stay = false,
  onConfirm,
  children,
}: {
  open?: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  body: ReactNode
  action: string
  destructive?: boolean
  cancel?: string
  disabled?: boolean
  busy?: boolean
  stay?: boolean
  onConfirm: () => void
  children?: ReactNode
}) {
  const t = useT()
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next || !busy) && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancel ?? t('dialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={disabled || busy}
            className={destructive ? 'bg-red text-on-red hover:bg-red/90' : undefined}
            onClick={(event) => {
              if (stay) event.preventDefault()
              onConfirm()
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
