import { CommandError } from '@keiko/commands'
import { SyncHttpError } from '@keiko/data'
import { messageOf } from '../errors'
import type { SyncView } from './view'
import { SERVER_BEHIND } from './versions'

export const refusedAccount = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'anotherAccount'

export const heldBack = (error: unknown) =>
  error instanceof CommandError && error.code === 'unavailable'

const storageFull = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'storageFull'

export function failure(error: unknown): Partial<SyncView> {
  if (error instanceof SyncHttpError && error.reason === SERVER_BEHIND) {
    return { state: 'failed', reason: null, behind: { version: error.message || null } }
  }
  if (storageFull(error)) return { state: 'failed', reason: null, full: true }
  if (refusedAccount(error)) {
    return { state: 'idle', reason: null, dialog: { kind: 'anotherAccount' } }
  }
  if (error instanceof SyncHttpError && error.status === 401) {
    return { state: 'signedOut', expired: true, reason: null }
  }
  // `fetch` rejects with a TypeError when there's no connection.
  if (error instanceof TypeError || !navigator.onLine) return { state: 'offline', reason: null }
  if (heldBack(error)) {
    return { state: 'idle', reason: null }
  }
  return { state: 'failed', reason: messageOf(error), full: false }
}
