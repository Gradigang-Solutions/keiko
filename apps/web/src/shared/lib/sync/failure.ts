import { CommandError } from '@keiko/commands'
import { NEWER_APP, SyncHttpError } from '@keiko/data'
import { messageOf } from '../errors'
import { closedLocalNetwork } from '../native/localNetwork'
import { unreachable } from './serverFetch'
import type { SyncView } from './view'
import { APP_BEHIND, SERVER_BEHIND } from './versions'

export const refusedAccount = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'anotherAccount'

export const heldBack = (error: unknown) =>
  error instanceof CommandError && error.code === 'unavailable'

export function failure(error: unknown): Partial<SyncView> {
  const found = outcome(error)
  return serverAnswered(error) ? { behind: null, outdated: false, ...found } : found
}

export async function failedView(error: unknown): Promise<Partial<SyncView>> {
  const found = failure(error)
  if (found.state !== 'offline') return found
  return { ...found, localNetwork: await closedLocalNetwork() }
}

const engineRefused = (error: unknown): error is CommandError =>
  error instanceof CommandError && error.code === 'failed'

const serverAnswered = (error: unknown) =>
  engineRefused(error) || (error instanceof Error && 'status' in error)

function outcome(error: unknown): Partial<SyncView> {
  if (error instanceof SyncHttpError && error.reason === SERVER_BEHIND) {
    return { state: 'failed', reason: null, behind: { version: error.message || null } }
  }
  if (
    (error instanceof SyncHttpError && error.reason === APP_BEHIND) ||
    (engineRefused(error) && error.message === NEWER_APP)
  ) {
    return { state: 'failed', reason: null, outdated: true }
  }
  if (refusedAccount(error)) {
    return { state: 'idle', reason: null, dialog: { kind: 'anotherAccount' } }
  }
  if (error instanceof SyncHttpError && error.status === 401) {
    return { state: 'signedOut', expired: true, reason: null }
  }
  if (unreachable(error) || !navigator.onLine) return { state: 'offline', reason: null }
  if (heldBack(error)) {
    return { state: 'idle', reason: null }
  }
  return { state: 'failed', reason: messageOf(error) }
}
