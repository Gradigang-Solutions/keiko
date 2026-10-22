import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'
import { Avatar } from './Avatar'
import { DialogActions } from '@/shared/ui/dialogs/DialogActions'
import { useAccount } from '../hooks/useAccount'
import { messageOf } from '@/shared/lib/errors'
import { useBusy } from '@/shared/hooks/device/useRun'
import { saveProfile } from '../lib/saveProfile'
import { squarePicture } from '../lib/squarePicture'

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
  const { account } = useAccount()
  const [name, setName] = useState(current)
  const [picture, setPicture] = useState<{ hash: string; preview: string } | null | undefined>()
  const [busy, during] = useBusy()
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
      toast.error(messageOf(error))
    }
  }
  const renamed = name.trim() !== current
  const save = () => {
    const userId = account?.userId
    if (!userId || !name.trim()) return
    return during(
      async () => {
        await saveProfile(
          device,
          userId,
          {
            ...(renamed ? { name: name.trim() } : {}),
            ...(picture !== undefined ? { image: picture?.hash ?? null } : {}),
          },
          { name: name.trim(), email: account.email },
        )
        onClose()
      },
      (error) => toast.error(messageOf(error)),
    )
  }
  const shown = picture === undefined ? account?.image : (picture?.preview ?? null)
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-prompt">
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
          <DialogActions
            onCancel={onClose}
            action={t('editor.save')}
            disabled={busy || !name.trim() || (!renamed && picture === undefined)}
            submit
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}
