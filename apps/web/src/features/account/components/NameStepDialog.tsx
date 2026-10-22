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
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useT } from '@/shared/hooks/i18n/useT'
import { useRecoveryKeyShown } from '../lib/recoveryKey'
import { saveProfile } from '../lib/saveProfile'
import { useAccount } from '@/shared/hooks/useAccount'
import { useBusy } from '@/shared/lib/device/errors'

/** In session storage, so the question survives the reload into the new library. */
const asked = 'keiko:askName'
const listeners = new Set<() => void>()

const set = (userId: string | null) => {
  if (userId === null) sessionStorage.removeItem(asked)
  else sessionStorage.setItem(asked, userId)
  for (const listener of listeners) listener()
}

export const askName = (userId: string) => set(userId)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function NameStepDialog() {
  const t = useT()
  const device = useDevice()
  const userId = useSyncExternalStore(subscribe, () => sessionStorage.getItem(asked))
  const keyShown = useRecoveryKeyShown()
  const { account } = useAccount()
  const [name, setName] = useState('')
  const [busy, during] = useBusy()
  const [failed, setFailed] = useState(false)
  if (userId === null || keyShown || account?.userId !== userId) return null

  const save = () => {
    setFailed(false)
    return during(
      async () => {
        await saveProfile(device, userId, { name }, { name: name.trim(), email: account.email })
        set(null)
      },
      (error) => {
        console.error(error)
        setFailed(true)
      },
    )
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
          {failed && <p className="text-ui text-amber">{t('name.failed')}</p>}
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
