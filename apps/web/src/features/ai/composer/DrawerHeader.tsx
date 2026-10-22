import { DrawerTitle } from '@keiko/ui-web/components/drawer'
import { IconButton } from '@/components/buttons/IconButton'
import { ChevronBack } from '@/components/rows/ChevronBack'
import { useT } from '@/lib/i18n/useT'

/** A drawer's title: for screen readers alone, or shown with a way back. */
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
