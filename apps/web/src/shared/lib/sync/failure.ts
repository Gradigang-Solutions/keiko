import { CommandError } from '@keiko/commands'
import { SyncHttpError } from '@keiko/data'
import { messageOf } from '../errors'
import type { SyncView } from './view'
import { APP_BEHIND, SERVER_BEHIND } from './versions'

export const refusedAccount = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'anotherAccount'

export const heldBack = (error: unknown) =>
  error instanceof CommandError && error.code === 'unavailable'

export function failure(error: unknown): Partial<SyncView> {
  const found = outcome(error)
  const unanswered = found.state === 'offline' || heldBack(error)
  return unanswered ? found : { behind: null, outdated: false, ...found }
}

function outcome(error: unknown): Partial<SyncView> {
  if (error instanceof SyncHttpError && error.reason === SERVER_BEHIND) {
    return { state: 'failed', reason: null, behind: { version: error.message || null } }
  }
  if (error instanceof SyncHttpError && error.reason === APP_BEHIND) {
    return { state: 'failed', reason: null, outdated: true }
  }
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
  return { state: 'failed', reason: messageOf(error) }
}
