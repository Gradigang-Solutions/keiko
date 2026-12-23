import { useEffect, useRef } from 'react'
import { registerDevice } from '@/features/account'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import type { SyncController } from '@/shared/lib/sync/controller'

export function useKeepRegistered(device: WebDevice, sync: SyncController) {
  const { lastSyncedAt } = useSyncView(sync)
  const userId = useQuery('account.get', undefined)?.userId ?? null
  const registered = useRef<string | null>(null)
  useEffect(() => {
    if (!shell() || registered.current === userId) return
    registered.current = null
    if (!userId) return
    let current = true
    registerDevice(device)
      .then(() => {
        if (current) registered.current = userId
      })
      .catch(console.error)
    return () => {
      current = false
    }
  }, [device, userId, lastSyncedAt])
}
