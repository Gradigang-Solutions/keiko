import { CommandError, type RunRecord } from '@keiko/commands'
import { isSynced } from '@keiko/core'
import { SyncHttpError, type SyncProgress } from '@keiko/data'
import { useSyncExternalStore } from 'react'
import { leavingLibrary, settleOfflineSwitch } from '@/features/account'
import { signInUnderway } from '@/lib/auth'
import type { WebDevice } from '@/app/device'

export interface SyncView {
  /** `blocked`: stored sync data this app can't read (update Keiko). */
  state: 'idle' | 'syncing' | 'offline' | 'signedOut' | 'blocked' | 'failed'
  phase: string
  progress: SyncProgress | null
  media: { done: number; total: number } | null
  expired: boolean
  pending: number
  lastSyncedAt: number | null
  tried: boolean
  reason: string | null
  dialog:
    | null
    | { kind: 'replaced'; count: number }
    | { kind: 'attach'; count: number }
    | { kind: 'anotherAccount' }
  watching: boolean
  synced: null | { at: number; incoming: number }
  notice: null | {
    at: number
    kind: 'synced' | 'failed' | 'offline' | 'reviewing'
    reason?: string
  }
}

const TEN_MINUTES = 10 * 60 * 1000
const AFTER_WRITE_MS = 1500
const FIRST_RETRY_MS = 1000
const LONGEST_RETRY_MS = 30_000

const MERGE_CHOSEN = 'attachMerge'

const wroteSynced = (record: RunRecord) =>
  record.status === 'ok' &&
  !record.effects.includes('sync') &&
  record.tables.some((table) => isSynced(table))

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })

const refusedAccount = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'anotherAccount'

const heldBack = (error: unknown) => error instanceof CommandError && error.code === 'unavailable'

function failure(error: unknown): Partial<SyncView> {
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
  return { state: 'failed', reason: error instanceof Error ? error.message : String(error) }
}

export function createSyncController(device: WebDevice, signedIn: () => Promise<boolean>) {
  const { bus } = device
  let view: SyncView = {
    state: 'idle',
    phase: 'idle',
    progress: null,
    media: null,
    expired: false,
    pending: 0,
    lastSyncedAt: null,
    tried: false,
    reason: null,
    dialog: null,
    watching: false,
    synced: null,
    notice: null,
  }
  const listeners = new Set<() => void>()
  const set = (patch: Partial<SyncView>) => {
    view = { ...view, ...patch }
    for (const listener of listeners) listener()
  }
  device.onSyncProgress((progress) => set({ progress }))
  device.files.onDownload((media) => set({ media: media.done < media.total ? media : null }))
  let running: Promise<void> | null = null
  let asked = false
  /** A failure was shown and no sync worked since: the next ones fail quietly. */
  let failing = false
  let finished: { incoming: number } | null = null
  let quiet = false
  let held = false

  async function refresh() {
    const status = await bus.query('sync.status.get')
    const blocked = status.state === 'blocked'
    set({
      pending: status.pending,
      lastSyncedAt: status.lastSyncedAt,
      phase: status.state,
      ...(blocked ? { state: 'blocked', reason: status.reason ?? null } : {}),
      ...(status.state === 'replaced'
        ? { dialog: { kind: 'replaced', count: status.pending } }
        : {}),
    })
  }

  /** Asked by every sync until the user chooses, whatever started it (a reload included). */
  async function mustAsk(): Promise<number | null> {
    const status = await bus.query('sync.status.get')
    if (status.generation !== null || status.pending === 0) return null
    if ((await device.meta(MERGE_CHOSEN)) === true) return null
    // Unknown is no answer: a sync that can't tell doesn't run (it would merge without asking).
    const server = await device.serverStatus()
    return server.head > 0 ? status.pending : null
  }

  async function run(merge: boolean): Promise<void> {
    const error = await attempt(merge)
    if (!error) return
    const settled = await settleOfflineSwitch(device).catch(() => null)
    if (settled === 'signedOut') {
      await accountChanged()
      return
    }
    const again = settled === 'active' ? await attempt(merge) : error
    if (again) set(failure(again))
  }

  async function attempt(merge: boolean): Promise<SyncHttpError | undefined> {
    if (view.dialog?.kind === 'attach' || view.dialog?.kind === 'anotherAccount') return
    // A sign-in under way may have made another account's session the active one: this library
    // syncs once that's settled.
    if (signInUnderway() || leavingLibrary()) return
    // The choice holds until a sync attaches the library, should this one fail.
    if (merge) await device.setMeta(MERGE_CHOSEN, true)
    if (!(await signedIn())) {
      set({ state: 'signedOut', expired: false })
      await refresh()
      return
    }
    let ask: number | null = null
    if (!merge) {
      try {
        ask = await mustAsk()
      } catch (error) {
        if (refusedAccount(error)) return error as SyncHttpError
        set(failure(error))
        return
      }
    }
    if (ask !== null) {
      set({ dialog: { kind: 'attach', count: ask } })
      return
    }
    if (view.state === 'blocked') return
    set({ state: 'syncing', reason: null })
    try {
      const result = await bus.execute('sync.run')
      set({ state: 'idle', expired: false })
      if (result.status === 'synced') finished = { incoming: result.incoming }
      // Once the library is attached (it has a generation), the choice has done its work.
      if (
        (await device.meta(MERGE_CHOSEN)) !== undefined &&
        (await bus.query('sync.status.get')).generation !== null
      ) {
        await device.setMeta(MERGE_CHOSEN, undefined)
      }
      if (result.status === 'synced' && result.incoming > 0) {
        set({ synced: { at: Date.now(), incoming: result.incoming } })
      }
      const settings = await bus.query('settings.get', { section: 'sync' })
      if (settings['sync.media'] !== false) {
        device.files
          .download()
          .catch((error: unknown) => console.error(error))
          .finally(() => set({ media: null }))
      }
    } catch (error) {
      if (refusedAccount(error)) {
        set({ state: 'idle' })
        return error as SyncHttpError
      }
      if (heldBack(error)) held = true
      set(failure(error))
    } finally {
      await refresh().catch(() => {})
    }
  }

  function syncNow({ merge = false, asked: byUser = false, live = false } = {}): Promise<void> {
    // Asked for while one runs: that run's outcome is the answer, its dialog shown at once.
    if (byUser) {
      asked = true
      set({ watching: true })
    }
    if (!running) quiet = live
    running ??= run(merge).finally(() => {
      running = null
      set({ watching: false, ...(view.tried ? {} : { tried: true }) })
      notify()
    })
    return running
  }

  function notify() {
    const byUser = asked
    const done = finished
    const reviewing = held
    asked = false
    finished = null
    held = false
    const at = Date.now()
    if (reviewing) {
      if (byUser) set({ notice: { at, kind: 'reviewing' } })
    } else if (done) {
      failing = false
      if (done.incoming === 0 && (byUser || !quiet)) set({ notice: { at, kind: 'synced' } })
    } else if (view.state === 'failed') {
      if (byUser || !failing) {
        set({ notice: { at, kind: 'failed', ...(view.reason ? { reason: view.reason } : {}) } })
      }
      failing = true
    } else if (view.state === 'offline' && byUser) {
      set({ notice: { at, kind: 'offline' } })
    }
  }

  async function auto(live = false) {
    const settings = await bus.query('settings.get', { section: 'sync' })
    if (settings['sync.auto'] !== false) await syncNow({ live })
  }

  /** The run under way may have pulled or pushed before what calls for this sync happened. */
  function autoAfter(live = false) {
    void (running ?? Promise.resolve()).then(() => auto(live))
  }

  let channel: AbortController | null = null
  let started = false
  /** Only the latest `updateChannel` call acts. */
  let turns = 0

  async function updateChannel() {
    const turn = ++turns
    const settings = await bus.query('settings.get', { section: 'sync' })
    const wanted =
      started &&
      settings['sync.auto'] !== false &&
      settings['sync.live'] === true &&
      (await signedIn())
    if (turn !== turns) return
    if (wanted && !channel) channel = openChannel()
    else if (!wanted && channel) closeChannel()
  }

  function closeChannel() {
    channel?.abort()
    channel = null
  }

  /** Read with `fetch`, not `EventSource`, so a bearer token works for it too. */
  function openChannel(): AbortController {
    const controller = new AbortController()
    const { signal } = controller
    void (async () => {
      let wait = FIRST_RETRY_MS
      while (!signal.aborted) {
        const opened = Date.now()
        try {
          const accountId = device.library.accountId
          const response = await fetch('/api/sync/events', {
            headers: accountId ? { 'x-keiko-account': accountId } : {},
            signal,
          })
          if (!response.ok || !response.body) throw new Error(`Events: ${response.status}`)
          autoAfter(true)
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
          let buffer = ''
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += value
            const messages = buffer.split('\n\n')
            buffer = messages.pop() ?? ''
            // A message with data is a change; comments (`: ping`) only keep the stream open.
            if (messages.some((message) => /^data:/m.test(message))) autoAfter(true)
          }
        } catch {}
        if (signal.aborted) break
        // A connection that held as long as the longest wait was a good one: start over.
        if (Date.now() - opened >= LONGEST_RETRY_MS) wait = FIRST_RETRY_MS
        await pause(wait, signal)
        wait = Math.min(wait * 2, LONGEST_RETRY_MS)
      }
    })()
    return controller
  }

  let writes: ReturnType<typeof setTimeout> | undefined

  /** Never while a review is in progress on this device: its end syncs. */
  function afterWrite() {
    if (!channel) return
    clearTimeout(writes)
    writes = setTimeout(() => {
      void bus
        .query('review.session.state.get', {})
        .then((session) => {
          if (!session?.inProgress) autoAfter(true)
        })
        .catch(() => {})
    }, AFTER_WRITE_MS)
  }

  async function accountChanged() {
    set({ expired: false, state: (await signedIn()) ? 'idle' : 'signedOut' })
    await updateChannel()
  }

  const onOffline = () => set({ state: 'offline' })

  function start(): () => void {
    // Only when the last sync is as old as the timer's: an Alt-Tab away isn't a reason.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const last = view.lastSyncedAt
      if (last === null || Date.now() - last >= TEN_MINUTES) void auto()
    }
    const onOnline = () => {
      void auto()
      if (channel) {
        closeChannel()
        void updateChannel()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    const timer = setInterval(() => {
      if (!channel) void auto()
    }, TEN_MINUTES)
    const stopRuns = bus.onRun((record) => {
      if (record.status !== 'ok') return
      // A proposal applied or rejected reaches the AI or MCP client at once, so it never
      // builds on one already dealt with. After the run under way: it may have pushed before.
      if (record.effects.includes('syncAfter')) autoAfter()
      else if (wroteSynced(record)) afterWrite()
      if (record.effects.includes('liveSync')) void updateChannel()
    })
    void auto()
    started = true
    void updateChannel()
    return () => {
      started = false
      // An update under way doesn't open the channel after this.
      turns++
      closeChannel()
      clearTimeout(writes)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      clearInterval(timer)
      stopRuns()
    }
  }

  return {
    get: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    start,
    syncNow,
    refresh,
    show(dialog: SyncView['dialog']) {
      set({ dialog })
    },
    dismissSynced() {
      set({ synced: null })
    },
    hideProgress() {
      set({ watching: false })
    },
    dismissNotice() {
      set({ notice: null })
    },
    accountChanged,
  }
}

export type SyncController = ReturnType<typeof createSyncController>

export function useSyncView(controller: SyncController): SyncView {
  return useSyncExternalStore(controller.subscribe, controller.get)
}
