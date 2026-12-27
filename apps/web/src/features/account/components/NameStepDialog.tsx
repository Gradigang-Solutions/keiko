import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'
import { endNameStep, useNameStep } from '../hooks/useNameStep'
import { useRecoveryKeyShown } from '../hooks/useRecoveryKey'
import { saveProfile } from '../lib/saveProfile'
import { useAccount } from '../hooks/useAccount'
import { useBusy } from '@/shared/hooks/device/useRun'

export function NameStepDialog() {
  const t = useT()
  const device = useDevice()
  const userId = useNameStep()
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
        endNameStep()
      },
      (error) => {
        console.error(error)
        setFailed(true)
      },
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && endNameStep()}>
      <DialogContent>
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
            <Button type="button" variant="ghost" disabled={busy} onClick={() => endNameStep()}>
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
