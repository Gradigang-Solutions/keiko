import {
  compareHlc,
  filesOf,
  keptFiles,
  CancelledError,
  type IdGenerator,
  type JsonValue,
  type Store,
  type SyncRow,
  type SyncedKey,
} from '@keiko/core'
import { z } from 'zod'
import { noRoomForFiles } from './http.ts'
import type { SyncServer } from './types.ts'

class SyncError extends Error {
  override name = 'SyncError'
}

type Progress = { done: number; total?: number }
type Signal = { readonly aborted: boolean }

export interface SyncEngineOptions {
  /** Sync's own state is in its meta, so a restart carries on. */
  store: Store
  server: SyncServer
  /** Carries on after every row it takes in. */
  clock: { receive(hlc: string): void; last(): string }
  now(): number
  ids: IdGenerator
  /** Uploads, before the rows are pushed, the files they refer to that this device holds. */
  files?: {
    upload(
      blobIds: readonly string[],
      onProgress?: (progress: { done: number; total: number }) => void,
    ): Promise<void>
  }
  backup?(reason: 'download' | 'file' | 'version'): Promise<string>
  /** What refers to the replaced library (the undo history) goes. */
  onReplaced?(): Promise<void> | void
  pushBytes?: number
  /** Merged a chunk at a time, so the progress follows the merge, where a slow device spends its time. */
  mergeRows?: number
  /** From this many rows to come, a download merges rows only and derives once at the end. */
  largeDownload?: number
  uploadBytes?: number
  /** Called with null once the operation is over, however it ended. */
  onProgress?(progress: SyncProgress | null): void
}

/** `prepare` counts cards, `media` files, the others rows; `total` null when unknown. */
export interface SyncProgress {
  step: 'download' | 'prepare' | 'media' | 'upload'
  done: number
  total: number | null
}

export interface SyncResult {
  status: 'synced' | 'replaced'
  incoming: number
  pushed: number
  filesWaiting?: number
}

export interface SyncStatus {
  /**
   * `replaced`: the server's library was replaced while this device has changes of its own:
   * Upload or Download decides. `blocked`: the server holds rows this app can't read.
   */
  state: 'idle' | 'syncing' | 'replaced' | 'blocked'
  reason?: string
  generation: string | null
  pending: number
  lastSyncedAt: number | null
  progress: SyncProgress | null
}

const META = 'sync'
const SYNC_META_FORMAT = 2

const syncMeta = z.object({
  v: z.literal(SYNC_META_FORMAT),
  generation: z.string().nullable(),
  cursor: z.number().int().min(0),
  lastSyncedAt: z.number().nullable(),
  replaced: z.boolean(),
  blocked: z.string().nullable(),
  filesWaiting: z.array(z.string()).default([]),
})
type SyncMeta = z.infer<typeof syncMeta>
const NO_META: SyncMeta = {
  v: SYNC_META_FORMAT,
  generation: null,
  cursor: 0,
  lastSyncedAt: null,
  replaced: false,
  blocked: null,
  filesWaiting: [],
}

export const NEWER_APP =
  'The server has changes from a newer version of Keiko. Update Keiko to keep syncing.'

const keyOf = (rows: readonly SyncRow[]): SyncedKey | undefined => {
  const last = rows.at(-1)
  return last && { table: last.table, id: last.id }
}

// Upload and Download replace one side's library with the other's; nothing else ever asks the user.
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
    // Sync state of another format: start over from the server.
    return parsed.success ? parsed.data : NO_META
  }

  async function updateMeta(patch: Partial<SyncMeta>) {
    await store.setMeta(META, { ...(await readMeta()), ...patch } as unknown as JsonValue)
  }

  /** The clock carries on after the rows, then each newer version replaces this one. */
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

  // None when the library holds nothing: there'd be nothing to restore.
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

  async function emptyHere() {
    const backupId = await keepCopy('download')
    await store.clearSynced()
    await updateMeta({ generation: null, cursor: 0, replaced: false })
    await options.onReplaced?.()
    return backupId
  }

  // Each page is kept as it comes, so a pull cut short carries on after it. A replaced library
  // comes down whole, unless this device has changes of its own: then `replaced`.
  async function pull(): Promise<number | 'replaced'> {
    let { generation, cursor } = await readMeta()
    // Holding nothing, this device has nothing a removal could remove: graves stay on the server.
    let empty = cursor === 0 && (await store.syncedRows({ maxBytes: 1 })).length === 0
    let incoming = 0
    let done = 0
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
          onProgress: (prepared) => report({ step: 'prepare', ...prepared }),
        })
      }
    }
  }

  let waiting = new Set<string>()
  let noRoom = false

  async function sendFiles(blobIds: readonly string[]): Promise<boolean> {
    if (!options.files || blobIds.length === 0) return true
    if (noRoom) {
      for (const id of blobIds) waiting.add(id)
      return false
    }
    report({ step: 'media', done: 0, total: blobIds.length })
    try {
      await options.files.upload(blobIds, ({ done, total }) =>
        report({ step: 'media', done, total }),
      )
      return true
    } catch (error) {
      if (!noRoomForFiles(error)) throw error
      noRoom = true
      for (const id of blobIds) waiting.add(id)
      return false
    }
  }

  async function uploadFiles(rows: readonly SyncRow[]) {
    await sendFiles([...new Set(rows.flatMap((row) => filesOf(row.table, row.row)))])
  }

  const keepWaiting = () => updateMeta({ filesWaiting: [...waiting] })

  async function withWaitingFiles<T>(operation: () => Promise<T>): Promise<T> {
    waiting = new Set((await readMeta()).filesWaiting)
    noRoom = false
    try {
      const before = [...waiting]
      if (await sendFiles(before)) for (const id of before) waiting.delete(id)
      return await operation()
    } finally {
      await keepWaiting()
    }
  }

  // The device's work and the server's overlap: while a batch is at the server the next is read,
  // and the one sent is marked while the next goes up (one after the other, a long push idled the
  // network half its time). Rows written meanwhile among those read go up in a pass from the start.
  async function push(): Promise<number | 'replaced'> {
    const total = await store.pendingCount()
    let { generation, cursor } = await readMeta()
    let pushed = 0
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
            await keepWaiting()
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

  // The server switches at the last part; rows written before the upload began count as pushed.
  async function uploadLibrary(signal?: Signal, onProgress?: (progress: Progress) => void) {
    const startedAt = options.clock.last()
    const uploadId = options.ids.next()
    let page = await store.syncedRows({ maxBytes: uploadBytes })
    let sent = 0
    for (let part = 0; ; part++) {
      if (signal?.aborted) throw new CancelledError()
      const after = keyOf(page)
      const next = after ? await store.syncedRows({ after, maxBytes: uploadBytes }) : []
      onProgress?.({ done: sent })
      const now = options.now()
      await sendFiles([...new Set(page.flatMap((row) => keptFiles(row.table, row.row, now)))])
      report({ step: 'upload', done: sent, total: null })
      // Graves too: once it's done they count as pushed, and a removal must still win over an
      // older version a library merged in later brings.
      const result = await server.upload({ uploadId, part, last: next.length === 0, rows: page })
      if (!result.ok) throw new SyncError(`The server refused this library: ${result.message}`)
      sent += page.length
      if (result.done) {
        await keepWaiting()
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
    run(): Promise<SyncResult> {
      return exclusive(async () => {
        // A blocked sync tries again: the app may have been updated since.
        await updateMeta({ blocked: null })
        const incoming = await pull()
        if (incoming === 'replaced') return { status: 'replaced', incoming: 0, pushed: 0 }
        const pushed = await withWaitingFiles(push)
        const waits = waiting.size > 0 ? { filesWaiting: waiting.size } : {}
        if (pushed === 'replaced') return { status: 'replaced', incoming, pushed: 0, ...waits }
        await updateMeta({ lastSyncedAt: options.now(), replaced: false })
        return { status: 'synced', incoming, pushed, ...waits }
      })
    },

    download(): Promise<{ backupId: string }> {
      return exclusive(async () => {
        const backupId = await emptyHere()
        const incoming = await pull()
        if (incoming === 'replaced') throw new SyncError('The server’s library changed: try again')
        await updateMeta({ lastSyncedAt: options.now() })
        return { backupId: backupId ?? '' }
      })
    },

    /** Every row is this device's again, to push wherever it syncs next, as a library that never synced. */
    leaveAccount(): Promise<void> {
      return exclusive(async () => {
        await store.markUnpushed()
        await store.setMeta(META, undefined)
      })
    },

    upload(): Promise<{ generation: string }> {
      return exclusive(async () => ({ generation: await withWaitingFiles(() => uploadLibrary()) }))
    },

    /**
     * A library that has synced with an account can only be replaced with `remote`; one already
     * holding exactly these rows changes nothing.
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
        if (remote) await withWaitingFiles(() => uploadLibrary(signal))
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
