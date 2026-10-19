import { CommandError } from '@keiko/commands'
import { SyncHttpError, type SyncProgress } from '@keiko/data'
import { useSyncExternalStore } from 'react'
import { leavingLibrary, settleOfflineSwitch } from '@/features/account'
import { signInUnderway } from '@/lib/auth'
import type { WebDevice } from '@/app/device'

/** What the sidebar and the sync screens show (screen 14). */
export interface SyncView {
  /**
   * `signedOut`: no account on the device, or its session ended (`expired`); `offline`: the
   * server can't be reached; `blocked`: stored sync data this app can't read (update Keiko).
   */
  state: 'idle' | 'syncing' | 'offline' | 'signedOut' | 'blocked' | 'failed'
  /** The engine's state, as its status last said (`replaced`: Upload or Download decides). */
  phase: string
  /**
   * How far the sync in progress is and the steps it goes through, as the engine reports them
   * (Y1, the status line); null when none runs.
   */
  progress: SyncProgress | null
  /** The library's files coming down after a sync, while "Sync media" is on: how many so far. */
  media: { done: number; total: number } | null
  expired: boolean
  pending: number
  lastSyncedAt: number | null
  /**
   * A sync was tried this session, whatever came of it (done, failed, or nothing to do yet);
   * set once the run is over, its status (`lastSyncedAt`) read.
   */
  tried: boolean
  /** Why it failed, or what to do when blocked. */
  reason: string | null
  /**
   * The sync screen open: the account's library replaced while this device has changes (Upload
   * or Download), attaching a library made without an account, or the browser's active account
   * being another than the library's.
   */
  dialog:
    | null
    | { kind: 'replaced'; count: number }
    | { kind: 'attach'; count: number }
    | { kind: 'anotherAccount' }
  /**
   * A sync the user asked for (Sync now) is under way: its dialog shows how it goes (Y1), from
   * the moment it's asked for, until it ends or they hide it.
   */
  watching: boolean
  /** The last sync that brought changes, for the "Synced" toast (Y2a). */
  synced: null | { at: number; incoming: number }
  /**
   * How a run ended, for a toast: synced (any run, nothing came in: the changes toast says the
   * rest), failed (once until a sync works again), or offline (asked for).
   */
  notice: null | { at: number; kind: 'synced' | 'failed' | 'offline'; reason?: string }
}

const TEN_MINUTES = 10 * 60 * 1000

/** What the user does with a proposal that its maker must learn of: applied, or rejected whole. */
const AFTER_PROPOSAL: ReadonlySet<string> = new Set(['proposal.apply', 'proposal.discard'])

/** The device's meta: the user chose to merge its library into the account's (server.md §3.4). */
const MERGE_CHOSEN = 'attachMerge'

/** The server refused the browser's active session: another account's than the library's. */
const refusedAccount = (error: unknown) =>
  error instanceof SyncHttpError && error.reason === 'anotherAccount'

/** What a failed run means for the user. */
function failure(error: unknown): Partial<SyncView> {
  if (refusedAccount(error)) {
    return { state: 'idle', reason: null, dialog: { kind: 'anotherAccount' } }
  }
  if (error instanceof SyncHttpError && error.status === 401) {
    return { state: 'signedOut', expired: true, reason: null }
  }
  // `fetch` rejects with a TypeError when there's no connection.
  if (error instanceof TypeError || !navigator.onLine) return { state: 'offline', reason: null }
  if (error instanceof CommandError && error.code === 'unavailable') {
    // A review is in progress: it syncs after the session.
    return { state: 'idle', reason: null }
  }
  return { state: 'failed', reason: error instanceof Error ? error.message : String(error) }
}

/**
 * Runs sync for the app: on its own (at start, when the tab comes back, on reconnect, after a
 * review session, after a proposal is applied or rejected, every 10 minutes; while `sync.auto` is
 * on and an account is signed in), and when asked. One run at a time; every run goes through the
 * bus (`sync.run`).
 */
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
  // A sync's steps as the worker reports them, whatever started it (a sync, an upload, a
  // download).
  device.onSyncProgress((progress) => set({ progress }))
  // The media download's progress, as the worker reports it (cleared when the download ends).
  device.files.onDownload((media) => set({ media: media.done < media.total ? media : null }))
  let running: Promise<void> | null = null
  /** The run under way was asked for (Sync now): it says how it went, even when all is well. */
  let asked = false
  /** A failure was shown, and no sync has worked since: the next ones fail quietly. */
  let failing = false
  /** The run under way pulled and pushed: `synced`, with what came in; else null. */
  let finished: { incoming: number } | null = null

  /** The engine's own status: pending changes, last sync, blocked. */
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

  /**
   * Whether this sync must first ask how to attach the library (server.md §3.4): one that never
   * synced, holding changes, meeting an account that has a library. Asked by every sync until
   * the user chooses, whatever started it (a reload included).
   */
  async function mustAsk(): Promise<number | null> {
    const status = await bus.query('sync.status.get')
    if (status.generation !== null || status.pending === 0) return null
    if ((await device.meta(MERGE_CHOSEN)) === true) return null
    // Unknown is no answer: a sync that can't tell doesn't run (it would merge without asking).
    const server = await device.serverStatus()
    return server.head > 0 ? status.pending : null
  }

  /**
   * A sync. Refused because the browser's active account isn't the library's: after a switch
   * made offline (the user chose this library), its session becomes the active one and the sync
   * runs again; otherwise the user is asked which account to use.
   */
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

  /** One sync; the server's refusal of the active account, if that's how it ended. */
  async function attempt(merge: boolean): Promise<SyncHttpError | undefined> {
    // Attaching a library, or the account to use, waits for the user's choice.
    if (view.dialog?.kind === 'attach' || view.dialog?.kind === 'anotherAccount') return
    // A sign-in under way, or one taking the app to another library, may have made another
    // account's session the active one: this library syncs once that's settled.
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
      // The library's files come after, in the background, while "Sync media" is on.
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
      set(failure(error))
    } finally {
      await refresh().catch(() => {})
    }
  }

  /**
   * Syncs now, unless a sync is already running (then its result is the answer). `merge`: the
   * user chose to merge a library made without an account into the account's.
   */
  function syncNow({ merge = false, asked: byUser = false } = {}): Promise<void> {
    // Asked for while one runs: that run's outcome is the answer, and says how it went; its
    // dialog shows at once, whatever the run is waiting on.
    if (byUser) {
      asked = true
      set({ watching: true })
    }
    running ??= run(merge).finally(() => {
      running = null
      set({ watching: false, ...(view.tried ? {} : { tried: true }) })
      notify()
    })
    return running
  }

  /** The toast a run that just ended calls for, if any (see `notice`). */
  function notify() {
    const byUser = asked
    const done = finished
    asked = false
    finished = null
    const at = Date.now()
    if (done) {
      failing = false
      if (done.incoming === 0) set({ notice: { at, kind: 'synced' } })
    } else if (view.state === 'failed') {
      if (byUser || !failing) {
        set({ notice: { at, kind: 'failed', ...(view.reason ? { reason: view.reason } : {}) } })
      }
      failing = true
    } else if (view.state === 'offline' && byUser) {
      set({ notice: { at, kind: 'offline' } })
    }
  }

  /** Syncs on its own, when `sync.auto` is on. */
  async function auto() {
    const settings = await bus.query('settings.get', { section: 'sync' })
    if (settings['sync.auto'] !== false) await syncNow()
  }

  /** After the account changed (signed in or out): the sidebar follows at once. */
  async function accountChanged() {
    set({ expired: false, state: (await signedIn()) ? 'idle' : 'signedOut' })
  }

  const onOffline = () => set({ state: 'offline' })

  function start(): () => void {
    // Back on the tab: a sync only when the last is as old as the timer's (an Alt-Tab away and back
    // isn't a reason to sync).
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const last = view.lastSyncedAt
      if (last === null || Date.now() - last >= TEN_MINUTES) void auto()
    }
    const onOnline = () => void auto()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    const timer = setInterval(() => void auto(), TEN_MINUTES)
    const stopRuns = bus.onRun((record) => {
      // After a review session: the sync it held back.
      if (record.commandId === 'review.end') void auto()
      // A proposal applied or rejected reaches the AI or MCP client that made it at once, so it
      // never builds on (or withdraws) one the user has already dealt with. After the run under
      // way, if any: it may have pushed before the change was made.
      if (record.status === 'ok' && AFTER_PROPOSAL.has(record.commandId)) {
        void (running ?? Promise.resolve()).then(auto)
      }
    })
    void auto()
    return () => {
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
    /** Shows a sync screen (or closes it, with null). */
    show(dialog: SyncView['dialog']) {
      set({ dialog })
    },
    dismissSynced() {
      set({ synced: null })
    },
    /** Hides the dialog of a sync asked for: it goes on, the account line showing it. */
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
