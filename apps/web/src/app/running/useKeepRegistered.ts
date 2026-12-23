import { useEffect, useRef } from 'react'
import { registerDevice } from '@/features/account'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSyncView } from '@/shared/hooks/sync/useSyncView'
import type { WebDevice } from '@/shared/lib/device'
import { shell } from '@/shared/lib/native/shell'
import type { SyncController } from '@/shared/lib/sync/controller'

export function useKeepRegistered(device: WebDevice, sync: SyncController) {
  const { lastSyncedAt } = useSyncView(sync)
  const userId = useQuery('account.get', undefined)?.userId
  const registered = useRef<string | null>(null)
  useEffect(() => {
    if (!shell() || !userId || registered.current === userId) return
    registerDevice(device).then(() => (registered.current = userId), console.error)
  }, [device, userId, lastSyncedAt])
}
