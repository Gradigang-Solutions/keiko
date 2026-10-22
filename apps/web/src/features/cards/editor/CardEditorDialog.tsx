import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { CardEditor } from './CardEditor'

/** The card editor in a dialog: full screen, or centred. Open while `cardId` is set. */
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
            ? 'inset-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 rounded-none'
            : 'top-10 flex h-[calc(100vh-5rem)] translate-y-0 flex-col overflow-hidden sm:max-w-[720px]',
        )}
      >
        <DialogTitle className="sr-only">{t('editor.card')}</DialogTitle>
        {cardId && <CardEditor cardId={cardId} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
