import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useT } from '@/shared/hooks/i18n/useT'
import { ProfileForm } from './ProfileForm'

export function ProfileDialog({
  name,
  open,
  onClose,
}: {
  name: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-prompt">
        <DialogHeader>
          <DialogTitle>{t('settings.editProfile')}</DialogTitle>
          <DialogDescription>{t('settings.editProfileBody')}</DialogDescription>
        </DialogHeader>
        <ProfileForm name={name} onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}
