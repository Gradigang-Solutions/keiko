import type { SyncRow } from '@keiko/core'

// The server keeps the newest version of each row with a `seq`, the order it took it in. A device
// pulls the rows past its last `seq`, keeps the newer version of each by HLC, then pushes the same
// way: nothing depends on order, so a lost reply or a retry is harmless. An upload starts a new
// `generation`; devices still on the old one download the new one.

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
  /** `after`: the cursor the device pulled up to, so the server can tell whether anything else came in. */
  push(request: {
    generation: string | null
    after: number
    rows: readonly SyncRow[]
  }): Promise<PushResult>
  upload(request: {
    uploadId: string
    part: number
    last: boolean
    rows: readonly SyncRow[]
  }): Promise<UploadResult>
  status(): Promise<ServerStatus>
}

export interface SyncServerHost {
  forUser(userId: string): SyncServer
}
