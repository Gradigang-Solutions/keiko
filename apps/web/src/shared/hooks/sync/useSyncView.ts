import { useSyncExternalStore } from 'react'
import type { SyncView, ViewStore } from '@/shared/lib/sync/view'

export function useSyncView(controller: Pick<ViewStore, 'get' | 'subscribe'>): SyncView {
  return useSyncExternalStore(controller.subscribe, controller.get)
}
