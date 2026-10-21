import type { Row, SyncRow, SyncedTable } from '@keiko/core'
import { z } from 'zod'

// The server keeps the newest version of each row with a `seq`, the order it took it in. A device
// pulls the rows past its last `seq`, keeps the newer version of each by HLC, then pushes the same
// way: nothing depends on order, so a lost reply or a retry is harmless. An upload starts a new
// `generation`; devices still on the old one download the new one.

// Rows are checked here only for what the rules read: the service checks each row against its table.
const syncRow = z.object({
  table: z.custom<SyncedTable>((value) => typeof value === 'string' && value !== ''),
  id: z.string().min(1),
  hlc: z.string().min(1),
  row: z.custom<Row<SyncedTable> | null>((value) => value !== undefined),
})

export const pullQuery = z.object({
  after: z.coerce.number().int().min(0),
  generation: z.string().min(1).optional(),
  graves: z.enum(['0', '1']).optional(),
})

/** `after`: the cursor the device pulled up to, so the server can tell whether anything else came in. */
export const pushRequest = z.object({
  generation: z.string().min(1).nullable(),
  after: z.number().int().min(0),
  rows: z.array(syncRow).readonly(),
})
export type PushRequest = z.infer<typeof pushRequest>

export const uploadRequest = z.object({
  uploadId: z.string().min(1),
  part: z.number().int().min(0),
  last: z.boolean(),
  rows: z.array(syncRow).readonly(),
})
export type UploadRequest = z.infer<typeof uploadRequest>

export interface PullResult {
  generation: string
  head: number
  rows: SyncRow[]
  next: number
  more: boolean
  left: number
  /** The generation asked for is gone: `rows` start the current one, from its first row. */
  replaced: boolean
}

export type PushResult =
  | {
      ok: true
      generation: string
      head: number
      /** The new head when nothing but this push came after the cursor sent (its rows needn't come back); else null. */
      cursor: number | null
    }
  | { ok: false; reason: 'replaced'; generation: string }
  | { ok: false; reason: 'invalid'; message: string }

export type UploadResult =
  | { ok: true; done: false }
  | { ok: true; done: true; generation: string; head: number }
  | { ok: false; reason: 'invalid'; message: string }

export interface ServerStatus {
  generation: string
  head: number
  time: number
}

export interface SyncServer {
  /** `graves: false` leaves removals out, for a device holding nothing they could remove. */
  pull(
    after: number,
    generation: string | null,
    options?: { graves?: boolean },
  ): Promise<PullResult>
  push(request: PushRequest): Promise<PushResult>
  upload(request: UploadRequest): Promise<UploadResult>
  status(): Promise<ServerStatus>
}

export interface SyncServerHost {
  forUser(userId: string): SyncServer
}
