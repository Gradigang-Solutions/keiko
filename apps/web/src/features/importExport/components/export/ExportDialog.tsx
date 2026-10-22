import { Button } from '@keiko/ui-web/components/button'
import { DialogFooter } from '@keiko/ui-web/components/dialog'
import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useT } from '@/shared/hooks/i18n/useT'
import { ModalFrame } from '@/shared/ui/dialogs/modal/ModalFrame'
import { ExportForm } from './ExportForm'

export function ExportDialog() {
  const t = useT()
  const [open, setOpen] = useState(false)
  useUiAction('export.open', () => setOpen(true))
  const close = () => setOpen(false)
  return (
    <ModalFrame
      open={open}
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
  )
}
