import { CommandError } from '@keiko/commands'
import type { RebuildProgress, TableName } from '@keiko/core'
import { SyncHttpError } from '@keiko/data'

/**
 * How the page and the worker that runs the device talk (storage.md §4). The page calls the
 * device by path (`bus.execute`, `files.put`, `registry.libraryFor`), with plain data; what can't
 * cross a message (a progress callback, an abort signal, a listener) crosses as an id or a topic.
 * The worker calls the page for what needs the window (`ui.*`, a PDF's text).
 */

/** A call from the page: the device's method at `path`, with `args`. */
export interface Call {
  type: 'call'
  id: number
  path: string[]
  args: unknown[]
  /** For `bus.execute`: progress events go to this call; `abort` cancels it. */
  long?: boolean
}

/** The page cancels a call it made with `long` (its `signal` aborted). */
export interface Abort {
  type: 'abort'
  id: number
}

/** The page answers a call the worker made to it. */
export interface PageAnswer {
  type: 'pageAnswer'
  id: number
  value?: unknown
  error?: SentError
}

/** What the page tells the worker as it changes: whether there's a screen to go back to. */
export interface PageState {
  type: 'pageState'
  canGoBack: boolean
}

/** The page asks the worker to start the device, once. */
export interface Start {
  type: 'start'
}

export type ToWorker = Call | Abort | PageAnswer | PageState | Start

/** A call's answer. */
export interface Answer {
  type: 'answer'
  id: number
  value?: unknown
  error?: SentError
}

/** Progress of a long call (`Call.long`). */
export interface CallProgress {
  type: 'progress'
  id: number
  progress: { done: number; total?: number; message?: string }
}

/**
 * What a read depends on: the library's tables, and the device's chats (kept outside the library:
 * architecture/ai.md §7).
 */
export type ReadSource = TableName | 'chats' | 'history'

/** What a commit changed in the library (or all of it: `reset`), or the chats changing. */
export interface Changed {
  type: 'changed'
  tables: ReadSource[]
  reset: boolean
}

/** Something the device reports to whoever listens: a finished run, a run's activity. */
export interface Event {
  type: 'event'
  topic: 'run' | 'activity' | 'download' | 'sync' | 'answer'
  payload: unknown
}

/** The worker asks the page (the window's services): `ui.navigate`, `documents.pages`… */
export interface PageCall {
  type: 'pageCall'
  id: number
  path: string[]
  args: unknown[]
  /** No answer awaited (navigation, a `ui.*` action). */
  oneWay?: boolean
}

/** How the start goes: the rebuild's progress, then the device's description, or a failure. */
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

/** What the page knows of the device without asking: plain data, sent once it has started. */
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

/** An error as it crosses: its class by name, and what that class carries. */
export interface SentError {
  name: string
  message: string
  code?: string
  issues?: readonly string[]
  data?: Readonly<Record<string, string>>
  status?: number
  reason?: string | null
  stack?: string
  /** For a query that failed: the tables it read first (`QueryReads`). */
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

/**
 * The error again, as the page checks errors: a `CommandError` or a `SyncHttpError` of its
 * class; any other keeps its name (some are checked by name), message and status.
 */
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
