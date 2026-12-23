import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useEffectEvent } from 'react'
import { isAnotherLibrary } from '@/features/account'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { signInUnderway } from '@/shared/lib/account/auth/startSignIn'
import type { Library } from '@/shared/lib/account/library'
import { switchAccount } from '@/shared/lib/account/switchAccount'
import type { WebDevice } from '@/shared/lib/device'
import type { SyncController } from '@/shared/lib/sync/controller'
import { onBrowserReturn } from '../startup/browserReturn'
import { finishUnderway } from './resume'

const TOAST = 'browserSignIn'
const AGAIN_MS = 3_000

export function useLateSignIn(device: WebDevice, sync: SyncController): (library: Library) => void {
  const t = useT()
  const offer = (library: Library) => {
    toast.dismiss(TOAST)
    toast(t('signIn.otherLibrary'), {
      id: 'otherLibrary',
      duration: Infinity,
      action: {
        label: t('signIn.openLibrary'),
        onClick: () =>
          void switchAccount(device, library).catch((error: unknown) => reportFailure(t, error)),
      },
    })
  }
  const record = useEffectEvent(async (): Promise<boolean> => {
    try {
      if (!(await finishUnderway(device, offer))) return true
      await sync.accountChanged()
      void sync.syncNow()
      return true
    } catch (error) {
      toast.error(isAnotherLibrary(error) ? t('signIn.anotherLibrary') : String(error))
      return false
    }
  })

  useEffect(() => {
    const recordHeld = async () => {
      if ((await record()) && signInUnderway()) setTimeout(() => void recordHeld(), AGAIN_MS)
    }
    return onBrowserReturn((outcome) => {
      if (outcome === 'refused') toast.error(t('appSignIn.expired'), { id: TOAST })
      else if (outcome === 'unreachable') toast.error(t('signIn.retrying'), { id: TOAST })
      else {
        toast.success(t('appSignIn.readyUnnamed'), { id: TOAST })
        void recordHeld()
      }
    })
  }, [t])
  useEffect(() => {
    const onOnline = () => void record()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  return offer
}
