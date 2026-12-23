import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/shared/hooks/i18n/useT'
import { CardEditor } from './CardEditor'

export function CardEditorDialog({
  cardId,
  fullScreen = false,
  onClose,
}: {
  cardId: string | null
  fullScreen?: boolean
  onClose: () => void
}) {
  const t = useT()
  return (
    <Dialog open={cardId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'gap-0 p-0',
          fullScreen
            ? 'inset-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 rounded-none pt-safe pb-safe'
            : 'top-10 flex h-[calc(100vh-5rem)] translate-y-0 flex-col overflow-hidden sm:max-w-editor',
        )}
      >
        <DialogTitle className="sr-only">{t('editor.card')}</DialogTitle>
        {cardId && <CardEditor cardId={cardId} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
