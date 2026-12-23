import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useT } from '@/shared/hooks/i18n/useT'
import { ServerForm } from './ServerForm'

export function ServerDialog({
  open,
  leaving,
  onClose,
}: {
  open: boolean
  leaving?: string
  onClose: () => void
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-prompt">
        <DialogHeader>
          <DialogTitle>{t('server.title')}</DialogTitle>
          <DialogDescription>{t('server.body')}</DialogDescription>
        </DialogHeader>
        <ServerForm open={open} leaving={leaving} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}
