import type { SyncRow } from '@keiko/core'

/**
 * Sync the Anki way: the server keeps the newest version of each synced row of a user's library,
 * each with a `seq` (the order it took its version in). A device pulls the rows that changed since
 * the last `seq` it has, keeps whichever version of each row is newer (by HLC), then pushes its
 * own changes the same way. Nothing depends on order, so a lost reply or a retry is harmless.
 *
 * A library is one `generation`: an upload (a device replacing the server's library, a restore)
 * starts another, and devices still on the old one download the new one.
 */

/** One page of a pull. */
export interface PullResult {
  generation: string
  /** The server's last `seq`. */
  head: number
  /** Rows whose `seq` is after the one asked for, in `seq` order, a page of them. */
  rows: SyncRow[]
  /** Where the next pull starts: the last row's `seq`, or `head` when the page holds all. */
  next: number
  /** More rows follow: pull again from `next`. */
  more: boolean
  /**
   * How many rows there are after the `seq` asked for (graves left out when asked): this page's
   * and those still to come. What a download's progress counts towards.
   */
  left: number
  /**
   * The generation asked for is gone (the library was replaced): `rows` start the current one,
   * from its first row.
   */
  replaced: boolean
}

export type PushResult =
  | {
      ok: true
      generation: string
      head: number
      /**
       * Where the device's pulls can carry on from: the new head when nothing but this push came
       * after the cursor it sent (its own rows needn't come back); null otherwise.
       */
      cursor: number | null
    }
  /** The library was replaced since the device last pulled: its changes wait. */
  | { ok: false; reason: 'replaced'; generation: string }
  /** A row the server refuses (its shape, its time): `message` says why. */
  | { ok: false; reason: 'invalid'; message: string }

export type UploadResult =
  /** A part held aside, waiting for the next. */
  | { ok: true; done: false }
  /** The library became what was sent: a new generation, its rows numbered 1…`head`. */
  | { ok: true; done: true; generation: string; head: number }
  | { ok: false; reason: 'invalid'; message: string }

/** Where a user's library is on the server, and the server's time (for clock checks). */
export interface ServerStatus {
  generation: string
  head: number
  time: number
}

/** The server, as one user's device sees it. */
export interface SyncServer {
  /**
   * The rows changed after `after` in `generation` (null: the device has none yet). `graves:
   * false`: removals left out, for a device holding nothing they could remove.
   */
  pull(
    after: number,
    generation: string | null,
    options?: { graves?: boolean },
  ): Promise<PullResult>
  /**
   * Rows changed on the device: each one newer than the server's version replaces it. `after`:
   * the cursor the device pulled up to, so the server can tell it whether anything else came in.
   */
  push(request: {
    generation: string | null
    after: number
    rows: readonly SyncRow[]
  }): Promise<PushResult>
  /**
   * Replaces the library with the rows of all its parts, in order, as a new generation (Upload
   * this device, a library file): the parts are held aside until the `last` one arrives. The
   * replaced library stays restorable, as a backup on the server.
   */
  upload(request: {
    /** Chosen by the device for this upload; every part carries it. */
    uploadId: string
    /** 0, 1, 2… in order. */
    part: number
    last: boolean
    rows: readonly SyncRow[]
  }): Promise<UploadResult>
  status(): Promise<ServerStatus>
}

/** A sync server for many users, as devices reach it: each through its own user's view. */
export interface SyncServerHost {
  forUser(userId: string): SyncServer
}
