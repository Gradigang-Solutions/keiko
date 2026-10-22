import { CommandError } from '@keiko/commands'
import type { TableName } from '@keiko/core'
import { SyncHttpError } from '@keiko/data'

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
