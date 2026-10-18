import {
  compareHlc,
  filesOf,
  CancelledError,
  type IdGenerator,
  type JsonValue,
  type Store,
  type SyncRow,
  type SyncedKey,
} from '@keiko/core'
import { z } from 'zod'
import type { SyncServer } from './types.ts'

export class SyncError extends Error {
  override name = 'SyncError'
}

/** How a long operation reports how far it is, and learns it's cancelled. */
type Progress = { done: number; total?: number }
type Signal = { readonly aborted: boolean }

export interface SyncEngineOptions {
  /** The library this device works on. Sync's own state is in its meta: a restart carries on. */
  store: Store
  server: SyncServer
  /** This device's clock: it carries on after every row it takes in. */
  clock: { receive(hlc: string): void; last(): string }
  now(): number
  /** Upload ids. */
  ids: IdGenerator
  /**
   * Puts the files of rows about to be pushed on the server first (server.md §5): those this
   * device holds. One it doesn't hold isn't uploaded. `onProgress`: how many of `blobIds` are
   * done (uploaded, or not held here), as they finish.
   */
  files?: {
    upload(
      blobIds: readonly string[],
      onProgress?: (progress: { done: number; total: number }) => void,
    ): Promise<void>
  }
  /**
   * Keeps a copy of the library on this device before it's replaced, an earlier version saying
   * what replaced it (`reason`); returns its id.
   */
  backup?(reason: 'download' | 'file' | 'version'): Promise<string>
  /** After the library was replaced here: what refers to the old one (the undo history) goes. */
  onReplaced?(): Promise<void> | void
  /** About how many bytes of rows a push sends. Defaults to 8 MB. */
  pushBytes?: number
  /**
   * Rows merged in one transaction. Defaults to 1,000: a page is merged a chunk at a time, so the
   * progress follows the merge (where a slow device spends its time), not the page's arrival.
   */
  mergeRows?: number
  /**
   * Rows to come from which a download merges the rows only and computes the derived tables once
   * at the end, instead of after every chunk (a new device, a Download, a large import elsewhere).
   * Defaults to 5,000.
   */
  largeDownload?: number
  /** About how many bytes of rows each part of an upload sends. Defaults to 8 MB. */
  uploadBytes?: number
  /**
   * Called as a sync moves through its steps (`status().progress` holds the latest), and with
   * null once the operation is over, however it ended.
   */
  onProgress?(progress: SyncProgress | null): void
}

/**
 * Rows coming down from the server (counted as they're merged); after a large download, the
 * schedules, counts and history computed from them (`prepare`, counted in cards); then the files
 * this device's rows refer to (`media`, counted in files) and the rows going up; `total` null
 * when unknown.
 */
export interface SyncProgress {
  step: 'download' | 'prepare' | 'media' | 'upload'
  done: number
  total: number | null
}

export interface SyncResult {
  /** `replaced`: see `SyncStatus.state`. */
  status: 'synced' | 'replaced'
  /** Rows that came in and changed something here. */
  incoming: number
  /** Rows of this device's that went up. */
  pushed: number
}

export interface SyncStatus {
  /**
   * `replaced`: the server's library was replaced (an upload from another device)
   * while this device has changes of its own: Upload or Download decides. `blocked`: the server
   * holds rows this app can't read (`reason` says to update Keiko).
   */
  state: 'idle' | 'syncing' | 'replaced' | 'blocked'
  reason?: string
  generation: string | null
  pending: number
  lastSyncedAt: number | null
  /** Where a sync in progress is; null when none runs. */
  progress: SyncProgress | null
}

const META = 'sync'
const SYNC_META_FORMAT = 2

/** Sync state, in the library's meta. */
const syncMeta = z.object({
  v: z.literal(SYNC_META_FORMAT),
  /** The library generation this device has; null before its first sync. */
  generation: z.string().nullable(),
  /** The server `seq` this device has pulled up to. */
  cursor: z.number().int().min(0),
  lastSyncedAt: z.number().nullable(),
  /** The server's library was replaced while this device has changes: Upload or Download. */
  replaced: z.boolean(),
  /** Why sync stopped: the server has rows this app can't read. Kept across restarts. */
  blocked: z.string().nullable(),
})
type SyncMeta = z.infer<typeof syncMeta>
const NO_META: SyncMeta = {
  v: SYNC_META_FORMAT,
  generation: null,
  cursor: 0,
  lastSyncedAt: null,
  replaced: false,
  blocked: null,
}

const NEWER_APP =
  'The server has changes from a newer version of Keiko. Update Keiko to keep syncing.'

/** The key a page of synced rows ends at, to page on from. */
const keyOf = (rows: readonly SyncRow[]): SyncedKey | undefined => {
  const last = rows.at(-1)
  return last && { table: last.table, id: last.id }
}

/**
 * Sync the Anki way (sync.md): pull the rows changed since the last sync and keep the newest
 * version of each, then push this device's changes. Upload and Download replace one side's
 * library with the other's; nothing else ever asks the user anything.
 */
export function createSyncEngine(options: SyncEngineOptions) {
  const { store, server } = options
  const pushBytes = options.pushBytes ?? 8 * 1024 * 1024
  const mergeRows = options.mergeRows ?? 1000
  const largeDownload = options.largeDownload ?? 5000
  const uploadBytes = options.uploadBytes ?? 8 * 1024 * 1024
  let syncing = false
  let progress: SyncProgress | null = null
  const report = (next: SyncProgress) => {
    progress = next
    options.onProgress?.(next)
  }

  async function readMeta(): Promise<SyncMeta> {
    const stored = await store.meta(META)
    if (stored === undefined) return NO_META
    const parsed = syncMeta.safeParse(stored)
    // Sync state of another format (an app before this sync's): start over from the server.
    return parsed.success ? parsed.data : NO_META
  }

  async function updateMeta(patch: Partial<SyncMeta>) {
    await store.setMeta(META, { ...(await readMeta()), ...patch } as unknown as JsonValue)
  }

  /** Takes rows in: the clock carries on after them, then each newer version replaces this one. */
  async function take(rows: readonly SyncRow[], derive = true, onRows?: (rows: number) => void) {
    if (rows.length === 0) return 0
    let latest = rows[0]!.hlc
    for (const row of rows) if (compareHlc(row.hlc, latest) > 0) latest = row.hlc
    options.clock.receive(latest)
    try {
      return await store.merge(
        rows,
        derive ? undefined : { derive: false, ...(onRows ? { progress: onRows } : {}) },
      )
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'RowError') throw error
      await updateMeta({ blocked: NEWER_APP })
      throw new SyncError(NEWER_APP)
    }
  }

  /**
   * A copy of the library kept before it's replaced, an earlier version (`backup`): none when it
   * holds nothing, which there'd be nothing to restore from (a new library opened from a file).
   */
  async function keepCopy(reason: 'download' | 'file' | 'version') {
    for (let page = await store.syncedRows({ maxBytes: 64 * 1024 }); page.length > 0;) {
      if (page.some((row) => row.row !== null)) return (await options.backup?.(reason)) ?? null
      const last = page.at(-1)!
      page = await store.syncedRows({
        after: { table: last.table, id: last.id },
        maxBytes: 64 * 1024,
      })
    }
    return null
  }

  /** This device's library is about to become the server's: a copy kept first, then it's emptied. */
  async function emptyHere() {
    const backupId = await keepCopy('download')
    await store.clearSynced()
    await updateMeta({ generation: null, cursor: 0, replaced: false })
    await options.onReplaced?.()
    return backupId
  }

  /**
   * Pulls what changed since the cursor, page by page (each page kept as it comes: a pull cut
   * short carries on after it). A replaced library comes down whole, unless this device has
   * changes of its own: then it stops at `replaced`.
   */
  async function pull(): Promise<number | 'replaced'> {
    let { generation, cursor } = await readMeta()
    // Holding nothing, this device has nothing a removal could remove: graves stay on the server.
    let empty = cursor === 0 && (await store.syncedRows({ maxBytes: 1 })).length === 0
    let incoming = 0
    let done = 0
    // A large download merges the rows only; the derived tables are computed once, after.
    let stale = false
    try {
      for (;;) {
        const page = await server.pull(cursor, generation, empty ? { graves: false } : undefined)
        if (page.replaced) {
          if ((await store.pendingCount()) > 0) {
            await updateMeta({ replaced: true })
            return 'replaced'
          }
          await emptyHere()
          cursor = 0
          empty = true
        }
        generation = page.generation
        if (!stale && page.left >= largeDownload) {
          await store.markDerivedStale()
          stale = true
        }
        // The server says what's left: this page and what's still to come.
        const total = done + page.left
        // At once, before the page's first chunk merges: the step shows as soon as it's known.
        if (page.rows.length > 0) report({ step: 'download', done, total })
        // Rows only, a page per transaction: on the web a commit costs more the larger the library
        // grows, so fewer of them (a 39,000-row download in Chromium: 15 s in commits of 1,000
        // rows, 7.7 s a page at a time). The merge says how far it is meanwhile.
        const size = stale ? page.rows.length : mergeRows
        for (let at = 0; at < page.rows.length; at += size) {
          const chunk = page.rows.slice(at, at + size)
          const before = done
          incoming += await take(chunk, !stale, (rows) =>
            report({ step: 'download', done: before + rows, total }),
          )
          done += chunk.length
          report({ step: 'download', done, total })
        }
        cursor = page.next
        await updateMeta({ generation, cursor })
        if (!page.more) return incoming
      }
    } finally {
      // Also when the download stops midway: what came is counted. A device closed before this
      // computes them as it starts (`derivedVersion`).
      if (stale) {
        // Seconds on a phone for a whole library: a step of its own, not the download at 100%.
        report({ step: 'prepare', done: 0, total: null })
        await store.rebuildDerived({
          onProgress: ({ done, total }) => report({ step: 'prepare', done, total }),
        })
      }
    }
  }

  /** Uploads the files `rows` refer to (each once), before they're sent. */
  async function uploadFiles(rows: readonly SyncRow[]) {
    if (!options.files) return
    const blobIds = [...new Set(rows.flatMap((row) => filesOf(row.table, row.row)))]
    if (blobIds.length === 0) return
    report({ step: 'media', done: 0, total: blobIds.length })
    await options.files.upload(blobIds, ({ done, total }) => report({ step: 'media', done, total }))
  }

  /**
   * Pushes this device's changes, a batch of about `pushBytes` at a time. This device's work and
   * the server's overlap: while a batch is at the server, the next is read, and the one sent is
   * marked while the next goes up (one after the other, a long push idled the network half its
   * time). Rows written meanwhile among those read already go up in a pass from the start, once
   * the rest is through.
   */
  async function push(): Promise<number | 'replaced'> {
    const total = await store.pendingCount()
    let { generation, cursor } = await readMeta()
    let pushed = 0
    /** The batch sent last being marked pushed, its sync state kept. */
    let marking: Promise<void> = Promise.resolve()
    try {
      for (;;) {
        // What's marked never comes back from the start.
        await marking
        let batch = await store.pending({ maxBytes: pushBytes })
        if (batch.length === 0) return pushed
        while (batch.length > 0) {
          await uploadFiles(batch)
          report({ step: 'upload', done: pushed, total: Math.max(total, pushed + batch.length) })
          const sending = server.push({ generation, after: cursor, rows: batch })
          const reading = store.pending({ maxBytes: pushBytes, after: keyOf(batch)! })
          // Settled either way: a push refused or failed leaves it unread.
          reading.catch(() => undefined)
          const result = await sending
          if (!result.ok) {
            if (result.reason === 'replaced') {
              await marking
              await updateMeta({ replaced: true })
              return 'replaced'
            }
            throw new SyncError(`The server refused a change: ${result.message}`)
          }
          generation = result.generation
          if (result.cursor !== null) cursor = result.cursor
          const sent = batch
          const state = { generation, cursor }
          await marking
          marking = (async () => {
            await store.pushed(sent)
            await updateMeta(state)
          })()
          pushed += sent.length
          report({ step: 'upload', done: pushed, total: Math.max(total, pushed) })
          batch = await reading
        }
      }
    } finally {
      // A push that stops midway still keeps what reached the server.
      await marking.catch(() => undefined)
    }
  }

  /**
   * Sends the library as it is to the server, in parts, as a new generation (the server switches
   * at the last part). Every row written before it began is then pushed; the device carries on
   * from the new head.
   */
  async function uploadLibrary(signal?: Signal, onProgress?: (progress: Progress) => void) {
    const startedAt = options.clock.last()
    const uploadId = options.ids.next()
    let page = await store.syncedRows({ maxBytes: uploadBytes })
    let sent = 0
    for (let part = 0; ; part++) {
      if (signal?.aborted) throw new CancelledError()
      const after = keyOf(page)
      const next = after ? await store.syncedRows({ after, maxBytes: uploadBytes }) : []
      const rows = page.filter((row) => row.row !== null)
      onProgress?.({ done: sent })
      await uploadFiles(rows)
      report({ step: 'upload', done: sent, total: null })
      const result = await server.upload({ uploadId, part, last: next.length === 0, rows })
      if (!result.ok) throw new SyncError(`The server refused this library: ${result.message}`)
      sent += rows.length
      if (result.done) {
        await store.pushedUpTo(startedAt)
        await updateMeta({
          generation: result.generation,
          cursor: result.head,
          replaced: false,
          lastSyncedAt: options.now(),
        })
        return result.generation
      }
      page = next
    }
  }

  /** One sync operation at a time: a sync, a download, an upload queue up, never interleave. */
  let running: Promise<unknown> = Promise.resolve()
  function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const next = running.then(async () => {
      syncing = true
      try {
        return await operation()
      } finally {
        syncing = false
        progress = null
        options.onProgress?.(null)
      }
    })
    running = next.catch(() => undefined)
    return next
  }

  return {
    /** Pulls, then pushes. */
    run(): Promise<SyncResult> {
      return exclusive(async () => {
        // A blocked sync tries again: the app may have been updated since.
        await updateMeta({ blocked: null })
        const incoming = await pull()
        if (incoming === 'replaced') return { status: 'replaced', incoming: 0, pushed: 0 }
        const pushed = await push()
        if (pushed === 'replaced') return { status: 'replaced', incoming, pushed: 0 }
        await updateMeta({ lastSyncedAt: options.now(), replaced: false })
        return { status: 'synced', incoming, pushed }
      })
    },

    /** Download from server: this device's library becomes the server's (a backup kept here). */
    download(): Promise<{ backupId: string }> {
      return exclusive(async () => {
        const backupId = await emptyHere()
        const incoming = await pull()
        if (incoming === 'replaced') throw new SyncError('The server’s library changed: try again')
        await updateMeta({ lastSyncedAt: options.now() })
        return { backupId: backupId ?? '' }
      })
    },

    /**
     * The library leaves its account (deleted, say): every row is this device's again, to push
     * wherever it syncs next, from the start, as a library that never synced.
     */
    leaveAccount(): Promise<void> {
      return exclusive(async () => {
        await store.markUnpushed()
        await store.setMeta(META, undefined)
      })
    },

    /** Upload this device: the server's library becomes this device's. */
    upload(): Promise<{ generation: string }> {
      return exclusive(async () => ({ generation: await uploadLibrary() }))
    },

    /**
     * The library becomes `rows` (an imported library file), the current one backed up on this
     * device; with `remote`, it's then uploaded, replacing the server's. A library that has synced
     * with an account can only be replaced with `remote`; one already holding exactly these rows
     * changes nothing.
     */
    replaceLibrary(
      rows: readonly SyncRow[],
      {
        remote,
        reason = 'file',
        progress: onProgress,
        signal,
        keepFiles,
      }: {
        remote: boolean
        reason?: 'file' | 'version'
        progress?: (progress: Progress) => void
        signal?: Signal
        keepFiles?: () => Promise<void>
      },
    ) {
      return exclusive(async () => {
        const meta = await readMeta()
        if (!remote && meta.generation !== null) {
          throw new SyncError('This library syncs with an account: sign in to replace it')
        }
        if (remote && meta.blocked) throw new SyncError(meta.blocked)
        if (await holdsAlready(rows)) return { replaced: false, rows: rows.length }
        const backupId = (await keepCopy(reason)) ?? undefined
        await keepFiles?.()
        await store.clearSynced()
        const CHUNK = 1000
        for (let done = 0; done < rows.length; done += CHUNK) {
          if (signal?.aborted) throw new CancelledError()
          onProgress?.({ done, total: rows.length })
          await store.load(rows.slice(done, done + CHUNK), { pending: true })
        }
        await options.onReplaced?.()
        if (remote) await uploadLibrary(signal)
        return { replaced: true, rows: rows.length, ...(backupId ? { backupId } : {}) }
      })
    },

    async status(): Promise<SyncStatus> {
      const meta = await readMeta()
      const state = meta.blocked
        ? ('blocked' as const)
        : meta.replaced
          ? ('replaced' as const)
          : syncing
            ? ('syncing' as const)
            : ('idle' as const)
      return {
        state,
        ...(meta.blocked ? { reason: meta.blocked } : {}),
        generation: meta.generation,
        pending: await store.pendingCount(),
        lastSyncedAt: meta.lastSyncedAt,
        progress,
      }
    },
  }

  /** Whether the library holds exactly `rows` (an import run again): the same rows, versions. */
  async function holdsAlready(rows: readonly SyncRow[]) {
    const wanted = new Map(rows.map((row) => [`${row.table}\0${row.id}`, row.hlc]))
    let count = 0
    for (let page = await store.syncedRows({ maxBytes: uploadBytes }); page.length > 0;) {
      for (const row of page) {
        if (row.row === null) continue
        count++
        if (wanted.get(`${row.table}\0${row.id}`) !== row.hlc) return false
      }
      const after = keyOf(page)
      page = after ? await store.syncedRows({ after, maxBytes: uploadBytes }) : []
    }
    return count === wanted.size
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>
