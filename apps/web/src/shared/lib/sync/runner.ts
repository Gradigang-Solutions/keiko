import type { SyncHttpError } from '@keiko/data'
import type { WebDevice } from '../device'
import { leavingLibrary } from '../account/leaving'
import { settleOfflineSwitch } from '../account/switchAccount'
import { signInUnderway } from '../account/auth/startSignIn'
import { failedView, heldBack, refusedAccount } from './failure'
import type { ViewStore } from './view'
import { versionNotice } from './versionNotice'
import { newerThanApp } from './versions'

const MERGE_CHOSEN = 'attachMerge'

export function createSyncRunner(
  device: WebDevice,
  store: ViewStore,
  signedIn: () => Promise<boolean>,
  accountChanged: () => Promise<void>,
) {
  const { bus } = device
  const { set } = store
  let running: Promise<void> | null = null
  let asked = false
  /** A failure was shown and no sync worked since: the next ones fail quietly. */
  let failing = false
  let wasFull = false
  let finished: { incoming: number } | null = null
  let quiet = false
  let held = false

  async function refresh() {
    const status = await bus.query('sync.status.get')
    const blocked = status.state === 'blocked' && (await signedIn())
    set({
      pending: status.pending,
      lastSyncedAt: status.lastSyncedAt,
      phase: status.state,
      ...(blocked
        ? { state: 'blocked', reason: status.reason ?? null, behind: null, outdated: true }
        : {}),
      ...(status.state === 'replaced'
        ? { dialog: { kind: 'replaced', count: status.pending } }
        : {}),
    })
  }

  async function noteServer() {
    const server = await device.serverVersion()
    if (server !== null) set({ newer: newerThanApp(server) })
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
    if (again) set(await failedView(again))
  }

  async function attempt(merge: boolean): Promise<SyncHttpError | undefined> {
    const view = store.get()
    if (view.dialog?.kind === 'attach' || view.dialog?.kind === 'anotherAccount') return
    // A sign-in under way may have made another account's session the active one: this library
    // syncs once that's settled.
    if (signInUnderway() || leavingLibrary()) return
    // The choice holds until a sync attaches the library, should this one fail.
    if (merge) await device.setMeta(MERGE_CHOSEN, true)
    if (!(await signedIn())) {
      set({ state: 'signedOut', expired: false, behind: null, outdated: false })
      await refresh()
      return
    }
    let ask: number | null = null
    if (!merge) {
      try {
        ask = await mustAsk()
      } catch (error) {
        if (refusedAccount(error)) return error as SyncHttpError
        set(await failedView(error))
        await noteServer()
        return
      }
    }
    if (ask !== null) {
      set({ dialog: { kind: 'attach', count: ask }, behind: null, outdated: false })
      return
    }
    if (store.get().state === 'blocked' && !asked) return
    set({ state: 'syncing', reason: null })
    try {
      const result = await bus.execute('sync.run')
      const full = (result.filesWaiting ?? 0) > 0
      set({ state: 'idle', expired: false, full, behind: null, outdated: false })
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
      set(await failedView(error))
    } finally {
      await Promise.all([refresh(), noteServer()]).catch(() => {})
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
      set({ watching: false, ...(store.get().tried ? {} : { tried: true }) })
      notify()
    })
    return running
  }

  function notify() {
    const view = store.get()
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
      if (view.full) {
        if (byUser || !wasFull) set({ notice: { at, kind: 'synced', full: true } })
      } else if (done.incoming === 0 && (byUser || !quiet)) set({ notice: { at, kind: 'synced' } })
      wasFull = view.full
    } else if (view.state === 'failed' || view.state === 'blocked') {
      const refusal = versionNotice(view, null)
      if (refusal && refusal.kind !== 'update') {
        if (byUser) set({ notice: { at, kind: 'refused' } })
        return
      }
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

  return { refresh, syncNow, auto, autoAfter }
}

export type SyncRunner = ReturnType<typeof createSyncRunner>
