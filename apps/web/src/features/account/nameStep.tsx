import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { useState, useSyncExternalStore } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { useRecoveryKeyShown } from './recoveryKey'

/**
 * The account a passkey sign-up just made, to name: such an account starts as "Keiko" (no
 * provider gives it a name). Kept in this tab's session storage, so the question survives the
 * reload into the account's new library; asked once that library has recorded the account.
 */
const asked = 'keiko:askName'
const listeners = new Set<() => void>()

const set = (userId: string | null) => {
  if (userId === null) sessionStorage.removeItem(asked)
  else sessionStorage.setItem(asked, userId)
  for (const listener of listeners) listener()
}

/** Asks the new account's name, after its recovery key is saved. */
export const askName = (userId: string) => set(userId)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** "What should we call you?", once, after a passkey sign-up (13); Settings renames later. */
export function NameDialog() {
  const t = useT()
  const device = useDevice()
  const userId = useSyncExternalStore(subscribe, () => sessionStorage.getItem(asked))
  const keyShown = useRecoveryKeyShown()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (userId === null || keyShown || account?.userId !== userId) return null

  const save = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await device.bus.execute('account.profile.update', { name })
      const profile = { name: name.trim(), email: account.email, image: account.image }
      await device.registry.setProfile(userId, profile)
      device.library.profile = profile
      set(null)
    } catch (error) {
      console.error(error)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && set(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal">{t('name.title')}</DialogTitle>
          <DialogDescription>{t('name.body')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim()) void save()
          }}
        >
          <Input
            autoFocus
            dir="auto"
            maxLength={100}
            aria-label={t('name.label')}
            placeholder={t('name.label')}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {failed && <p className="text-[13px] text-amber">{t('name.failed')}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => set(null)}>
              {t('name.skip')}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {t('name.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
