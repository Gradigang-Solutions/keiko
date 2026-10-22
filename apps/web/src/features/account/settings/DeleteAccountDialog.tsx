import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { WithWord, WORD_MARK } from '@/components/dialogs/WithWord'
import { useDevice } from '@/lib/device/DeviceContext'
import { messageOf, reportFailure, useBusy } from '@/lib/device/errors'
import { saveFile } from '@/lib/files/saveFile'
import { useT } from '@/lib/i18n/useT'
import { reloadLibrary } from '@/lib/account/openLibrary'
import { reloadIntoSplash } from '@/lib/screen/splash'
import { useSync } from '@/lib/sync/context'
import { useFreshSignIn } from '../useFreshSignIn'

const word = 'delete'

/** Type the word to delete the account; this library stays here, or goes with it. */
export function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const fresh = useFreshSignIn()
  const [typed, setTyped] = useState('')
  const [keep, setKeep] = useState(true)
  const [busy, during] = useBusy()
  const { exporting, exportLibrary } = useExportLibrary()
  useEffect(() => {
    if (!open) return
    setTyped('')
    setKeep(true)
  }, [open])
  const remove = () =>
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
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('settings.deleteAccountTitle')}</DialogTitle>
            <DialogDescription>
              <WithWord
                text={t('settings.deleteAccountConfirm', { word: WORD_MARK })}
                word={word}
              />
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2.5 text-body">
            <Checkbox
              className="mt-0.5"
              checked={keep}
              onCheckedChange={(state) => setKeep(state === true)}
            />
            <span className="flex flex-col gap-0.5">
              {t('settings.deleteAccountKeep')}
              <span className="text-ui text-ink-3">{t('settings.deleteAccountKeepBody')}</span>
            </span>
          </label>
          {!keep && (
            <div className="flex flex-col items-start gap-2.5 rounded-lg border border-red/30 bg-red/5 px-3.5 py-3 text-ui text-ink-2">
              <span className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red" />
                {t('settings.deleteAccountWarning')}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting}
                onClick={() => void exportLibrary()}
              >
                {exporting && <LoaderCircle className="animate-spin" />}
                {t(exporting ? 'settings.exporting' : 'settings.deleteAccountExport')}
              </Button>
            </div>
          )}
          <Input
            dir="ltr"
            placeholder={word}
            aria-label={word}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={typed.trim() !== word || busy || exporting}
              onClick={() => void remove()}
            >
              {t('settings.deleteAccount')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {fresh.dialog}
    </>
  )
}

/** A .keiko file of the library with its media, before it goes. */
function useExportLibrary() {
  const t = useT()
  const device = useDevice()
  const [exporting, setExporting] = useState(false)
  const exportLibrary = async () => {
    setExporting(true)
    try {
      const file = await device.bus.execute('library.export', { media: true })
      await saveFile(device.exports, file)
      toast.success(t('settings.libraryExported', { name: file.name }))
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setExporting(false)
    }
  }
  return { exporting, exportLibrary }
}
