import { DrawerTitle } from '@keiko/ui-web/components/drawer'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { ChevronBack } from '../ChevronBack'
import { useT } from '@/shared/hooks/i18n/useT'

export function DrawerHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const t = useT()
  if (!onBack) return <DrawerTitle className="sr-only">{title}</DrawerTitle>
  return (
    <div className="flex items-center gap-1 pb-1">
      <IconButton label={t('ask.back')} size="lg" shape="round" tone="normal" onClick={onBack}>
        <ChevronBack className="text-current" />
      </IconButton>
      <DrawerTitle className="text-lead font-semibold">{title}</DrawerTitle>
    </div>
  )
}
