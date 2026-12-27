import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { WithWord, WORD_MARK } from '@/shared/ui/dialogs/WithWord'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { messageOf } from '@/shared/lib/errors'
import { reportFailure, useBusy } from '@/shared/hooks/device/useRun'
import { saveFile } from '@/shared/lib/saveFile'
import { useT } from '@/shared/hooks/i18n/useT'
import { reloadLibrary } from '../../lib/openLibrary'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'
import { useSync } from '@/shared/hooks/sync/useSync'
import { useFreshSignIn } from '../../hooks/useFreshSignIn'
import { DeleteAccountForm } from './DeleteAccountForm'

const word = 'delete'

export function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const fresh = useFreshSignIn()
  const [busy, during] = useBusy()
  const { exporting, exportLibrary } = useExportLibrary()
  const remove = (keep: boolean) =>
    during(
      async () => {
        const done = await fresh.run(async () => {
          await device.bus.execute('account.delete', undefined, { confirmed: true })
          return true
        })
        if (!done) return
        await device.bus.execute('account.signOut', undefined, { confirmed: true }).catch(() => {})
        if (!keep) {
          await device.registry.remove(device.library.id)
          reloadIntoSplash()
          return
        }
        await device.bus.execute('library.detach')
        await device.registry.detach(device.library.id)
        await reloadLibrary(device)
        onClose()
        await sync.accountChanged()
        toast(t('settings.accountDeleted'))
      },
      (error) => toast.error(messageOf(error)),
    )
  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !busy && !next && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.deleteAccountTitle')}</DialogTitle>
            <DialogDescription>
              <WithWord
                text={t('settings.deleteAccountConfirm', { word: WORD_MARK })}
                word={word}
              />
            </DialogDescription>
          </DialogHeader>
          <DeleteAccountForm
            word={word}
            busy={busy}
            exporting={exporting}
            onExport={() => void exportLibrary()}
            onCancel={onClose}
            onRemove={(keep) => void remove(keep)}
          />
        </DialogContent>
      </Dialog>
      {fresh.dialog}
    </>
  )
}

function useExportLibrary() {
  const t = useT()
  const device = useDevice()
  const [exporting, setExporting] = useState(false)
  const exportLibrary = async () => {
    setExporting(true)
    try {
      const file = await device.bus.execute('library.export', { media: true })
      if (!(await saveFile(device.exports, file))) return
      toast.success(t('settings.libraryExported', { name: file.name }))
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setExporting(false)
    }
  }
  return { exporting, exportLibrary }
}
