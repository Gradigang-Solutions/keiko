import type { SyncProgress } from '@keiko/data'
import type { ClosedLocalNetwork } from '../native/localNetwork'

export interface SyncView {
  /** `blocked`: stored sync data this app can't read (update Keiko). */
  state: 'idle' | 'syncing' | 'offline' | 'signedOut' | 'blocked' | 'failed'
  phase: string
  progress: SyncProgress | null
  media: { done: number; total: number } | null
  expired: boolean
  pending: number
  lastSyncedAt: number | null
  tried: boolean
  reason: string | null
  /** Files the account has no room for wait on this device. */
  full: boolean
  behind: { version: string | null } | null
  outdated: boolean
  newer: string | null
  localNetwork: ClosedLocalNetwork | null
  dialog:
    | null
    | { kind: 'replaced'; count: number }
    | { kind: 'attach'; count: number }
    | { kind: 'anotherAccount' }
  watching: boolean
  synced: null | { at: number; incoming: number }
  notice: null | {
    at: number
    kind: 'synced' | 'failed' | 'offline' | 'reviewing' | 'refused'
    reason?: string
    full?: true
  }
}

export function createViewStore() {
  let view: SyncView = {
    state: 'idle',
    phase: 'idle',
    progress: null,
    media: null,
    expired: false,
    pending: 0,
    lastSyncedAt: null,
    tried: false,
    reason: null,
    full: false,
    behind: null,
    outdated: false,
    newer: null,
    localNetwork: null,
    dialog: null,
    watching: false,
    synced: null,
    notice: null,
  }
  const listeners = new Set<() => void>()
  return {
    get: () => view,
    set(patch: Partial<SyncView>) {
      view = { ...view, ...patch }
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type ViewStore = ReturnType<typeof createViewStore>
