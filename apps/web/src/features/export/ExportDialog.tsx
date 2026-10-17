import { Button } from '@keiko/ui-web/components/button'
import { Dialog, DialogFooter } from '@keiko/ui-web/components/dialog'
import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useT } from '@/lib/language'
import { ModalFrame } from '@/components/ModalFrame'
import { ExportForm } from './ExportForm'

/**
 * The Export dialog (`ui.export.open`, from the ⌘P palette): Settings → Import & export's export,
 * the same choices, closed once the file is saved.
 */
export function ExportDialog() {
  const t = useT()
  const [open, setOpen] = useState(false)
  useUiAction('export.open', () => setOpen(true))
  const close = () => setOpen(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <ModalFrame
        title={t('settings.group.export')}
        description={t('export.body')}
        width="sm:max-w-[600px]"
        phoneLayout="sheet"
        form="export-dialog"
        action={t('settings.exportRun')}
        canSubmit
        onCancel={close}
      >
        {open && (
          <ExportForm
            id="export-dialog"
            framed
            onDone={close}
            footer={(busy) => (
              <DialogFooter className="hidden sm:flex">
                <Button type="button" variant="ghost" onClick={close}>
                  {t('dialog.cancel')}
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <LoaderCircle className="animate-spin" />}
                  {t(busy ? 'settings.exporting' : 'settings.exportRun')}
                </Button>
              </DialogFooter>
            )}
          />
        )}
      </ModalFrame>
    </Dialog>
  )
}
