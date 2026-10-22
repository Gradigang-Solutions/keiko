import { createContext, useContext } from 'react'
import type { SyncController } from '@/shared/lib/sync/controller'

export const SyncContext = createContext<SyncController | null>(null)

export function useSync(): SyncController {
  const sync = useContext(SyncContext)
  if (!sync) throw new Error('useSync outside the device')
  return sync
}
