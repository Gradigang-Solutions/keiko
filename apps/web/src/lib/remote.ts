import { CommandError } from '@keiko/commands'
import type { RebuildProgress, TableName } from '@keiko/core'
import { SyncHttpError } from '@keiko/data'

export interface Call {
  type: 'call'
  id: number
  path: string[]
  args: unknown[]
  long?: boolean
}

export interface Abort {
  type: 'abort'
  id: number
}

export interface PageAnswer {
  type: 'pageAnswer'
  id: number
  value?: unknown
  error?: SentError
}

export interface PageState {
  type: 'pageState'
  canGoBack: boolean
}

export interface Start {
  type: 'start'
}

export type ToWorker = Call | Abort | PageAnswer | PageState | Start

export interface Answer {
  type: 'answer'
  id: number
  value?: unknown
  error?: SentError
}

export interface CallProgress {
  type: 'progress'
  id: number
  progress: { done: number; total?: number; message?: string }
}

export type ReadSource = TableName | 'chats' | 'history'

export interface Changed {
  type: 'changed'
  tables: ReadSource[]
  reset: boolean
}

export interface Event {
  type: 'event'
  topic: 'run' | 'activity' | 'download' | 'sync' | 'answer'
  payload: unknown
}

export interface PageCall {
  type: 'pageCall'
  id: number
  path: string[]
  args: unknown[]
  oneWay?: boolean
}

export interface Started {
  type: 'started'
  device?: DeviceInfo
  error?: SentError
}
export interface StartProgress {
  type: 'startProgress'
  progress: RebuildProgress
}

export type FromWorker =
  Answer | CallProgress | Changed | Event | PageCall | Started | StartProgress

export interface DeviceInfo {
  deviceId: string
  library: {
    id: string
    accountId: string | null
    createdAt: number
    openedAt: number
    profile: { name: string; email: string | null; image: string | null } | null
  }
}

export interface SentError {
  name: string
  message: string
  code?: string
  issues?: readonly string[]
  data?: Readonly<Record<string, string>>
  status?: number
  reason?: string | null
  stack?: string
  tables?: { synced: TableName[]; local: TableName[] }
}

export function sendError(error: unknown): SentError {
  if (!(error instanceof Error)) return { name: 'Error', message: String(error) }
  const sent: SentError = { name: error.name, message: error.message }
  if (error.stack) sent.stack = error.stack
  const fields = error as unknown as Record<string, unknown>
  if (error instanceof CommandError) {
    sent.code = error.code
    sent.issues = error.issues
    if (error.data) sent.data = error.data
  }
  if (typeof fields['status'] === 'number') sent.status = fields['status']
  if ('reason' in fields) sent.reason = (fields['reason'] as string | null) ?? null
  if (fields['tables']) sent.tables = fields['tables'] as NonNullable<SentError['tables']>
  return sent
}

// Some errors are checked by name, so any other keeps its name.
export function receiveError(sent: SentError): Error {
  const error = rebuilt(sent)
  if (sent.tables) Object.assign(error, { tables: sent.tables })
  return error
}

function rebuilt(sent: SentError): Error {
  if (sent.name === 'CommandError') {
    return new CommandError(
      sent.code as ConstructorParameters<typeof CommandError>[0],
      sent.message,
      sent.issues ?? [],
      sent.data,
    )
  }
  if (sent.name === 'SyncHttpError') {
    return new SyncHttpError(sent.status ?? 0, sent.message, sent.reason ?? null)
  }
  const error = new Error(sent.message) as Error & { status?: number; reason?: string | null }
  error.name = sent.name
  if (sent.status !== undefined) error.status = sent.status
  if (sent.reason !== undefined) error.reason = sent.reason
  if (sent.stack) error.stack = sent.stack
  return error
}
