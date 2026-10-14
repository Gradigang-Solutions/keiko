import { createContext, useContext } from 'react'
import type { SyncController } from '@/features/sync'

export const SyncContext = createContext<SyncController | null>(null)

/** The app's sync: its state, and running it. */
export function useSync(): SyncController {
  const sync = useContext(SyncContext)
  if (!sync) throw new Error('useSync outside the device')
  return sync
}
