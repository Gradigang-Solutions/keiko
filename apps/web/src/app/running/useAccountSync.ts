import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useState } from 'react'
import { isAnotherLibrary } from '@/features/account'
import { signUpRefused } from '../startup/boot'
import { resumeSession } from './resume'
import { useLateSignIn } from './useLateSignIn'
import type { WebDevice } from '@/shared/lib/device'
import { useT } from '@/shared/hooks/i18n/useT'
import { createSyncController } from '@/shared/lib/sync/controller'

export function useAccountSync(device: WebDevice) {
  const t = useT()
  const [sync] = useState(() =>
    createSyncController(device, async () =>
      Boolean((await device.bus.query('account.get'))?.userId),
    ),
  )
  const [resumed, setResumed] = useState(false)

  useEffect(() => {
    if (signUpRefused) toast.error(t(`signIn.${signUpRefused}`), { id: 'signUpRefused' })
  }, [t])

  const offer = useLateSignIn(device, sync)

  // A provider's sign-in is picked up first; sync starts after, with the account it recorded.
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    resumeSession(device, offer)
      .then(() => sync.accountChanged())
      .catch((error: unknown) => {
        toast.error(isAnotherLibrary(error) ? t('signIn.anotherLibrary') : String(error))
      })
      .finally(() => {
        if (!live) return
        setResumed(true)
        stop = sync.start()
      })
    return () => {
      live = false
      stop?.()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the app starts
  }, [device, sync])

  return { sync, resumed }
}
