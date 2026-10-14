import { Button } from '@keiko/ui-web/components/button'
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
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { squarePicture } from '@/lib/files'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { Avatar } from '@/components/Avatar'

/** The account's name (`account.profile.update`), remembered for the account switcher too. */
export function ProfileDialog({
  name: current,
  open,
  onClose,
}: {
  name: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const device = useDevice()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [name, setName] = useState(current)
  /** A new picture (its file on this device, and a preview), or null to remove it. */
  const [picture, setPicture] = useState<{ hash: string; preview: string } | null | undefined>()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) {
      setName(current)
      setPicture(undefined)
    }
  }, [open, current])
  useEffect(() => () => void (picture && URL.revokeObjectURL(picture.preview)), [picture])
  const choose = async (file: File | undefined) => {
    if (!file) return
    try {
      const blob = await squarePicture(file)
      setPicture({ hash: await device.files.put(blob), preview: URL.createObjectURL(blob) })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }
  const renamed = name.trim() !== current
  const save = async () => {
    if (!account?.userId || !name.trim()) return
    setBusy(true)
    try {
      await device.bus.execute('account.profile.update', {
        ...(renamed ? { name: name.trim() } : {}),
        ...(picture !== undefined ? { image: picture?.hash ?? null } : {}),
      })
      const saved = await device.localStore.get('account', 'device')
      const profile = { name: name.trim(), email: account.email, image: saved?.image ?? null }
      await device.registry.setProfile(account.userId, profile)
      device.library.profile = profile
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const shown = picture === undefined ? account?.image : (picture?.preview ?? null)
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('settings.editProfile')}</DialogTitle>
          <DialogDescription>{t('settings.editProfileBody')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <div className="flex items-center gap-4">
            <span className="scale-[1.85] p-2.5">
              <Avatar name={name || current} image={shown} />
            </span>
            <span className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => input.current?.click()}
              >
                {t('settings.choosePicture')}
              </Button>
              {shown && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setPicture(null)}>
                  {t('settings.removePicture')}
                </Button>
              )}
            </span>
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                void choose(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </div>
          <Input dir="auto" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={busy || !name.trim() || (!renamed && picture === undefined)}
            >
              {t('editor.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
