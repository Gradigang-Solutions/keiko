import { shell } from '../native/shell'
import { APP_VERSION, updateFor } from './versions'
import type { SyncView } from './view'

export type VersionNotice =
  | { kind: 'appTooOld'; version: string | null }
  | { kind: 'serverTooOld'; version: string | null }
  | { kind: 'update'; version: string; unseen: boolean }

export function versionNotice(view: SyncView, seen: string | null): VersionNotice | null {
  const { behind, newer, outdated, phase, state } = view
  if (outdated || state === 'blocked' || phase === 'blocked') {
    return { kind: 'appTooOld', version: newer }
  }
  if (behind) return { kind: 'serverTooOld', version: behind.version }
  if (newer === null || (shell() && !updateFor(newer, APP_VERSION))) return null
  return { kind: 'update', version: newer, unseen: newer !== seen }
}
