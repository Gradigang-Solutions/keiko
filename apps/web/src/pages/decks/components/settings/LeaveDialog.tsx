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
import { Button } from '@keiko/ui-web/components/button'
import { useBlocker } from '@tanstack/react-router'
import { useT } from '@/shared/hooks/i18n/useT'

export function LeaveDialog({ onSave }: { onSave: () => Promise<boolean> }) {
  const t = useT()
  const leaving = useBlocker({ shouldBlockFn: () => true, withResolver: true })
  const save = () =>
    void onSave().then((saved) => (saved ? leaving.proceed?.() : leaving.reset?.()))
  return (
    <AlertDialog
      open={leaving.status === 'blocked'}
      onOpenChange={(open) => !open && leaving.reset?.()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('decks.leaveTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('decks.leaveBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('decks.keepEditing')}</AlertDialogCancel>
          <Button variant="outline" onClick={() => leaving.proceed?.()}>
            {t('decks.discard')}
          </Button>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault()
              save()
            }}
          >
            {t('decks.saveSettings')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
