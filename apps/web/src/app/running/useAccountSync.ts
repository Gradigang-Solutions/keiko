import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useState } from 'react'
import { isAnotherLibrary } from '@/features/account'
import { signUpRefused } from '../startup/boot'
import { onBrowserSignInFailure } from '../startup/browserReturn'
import { finishUnderway, resumeSession } from './resume'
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

  useEffect(
    () =>
      onBrowserSignInFailure((failure) =>
        toast.error(t(failure === 'refused' ? 'appSignIn.expired' : 'admin.unreachable'), {
          id: 'browserSignIn',
        }),
      ),
    [t],
  )

  useEffect(() => {
    const onOnline = () => {
      finishUnderway(device)
        .then(async (tried) => {
          if (!tried) return
          await sync.accountChanged()
          void sync.syncNow()
        })
        .catch((error: unknown) => {
          toast.error(isAnotherLibrary(error) ? t('signIn.anotherLibrary') : String(error))
        })
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `t` follows the language
  }, [device, sync])
  // A provider's sign-in is picked up first; sync starts after, with the account it recorded.
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    resumeSession(device)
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
