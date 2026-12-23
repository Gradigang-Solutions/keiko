import type { RunRecord } from '@keiko/commands'
import { isSynced } from '@keiko/core'
import type { WebDevice } from '../device'
import { closedLocalNetwork } from '../native/localNetwork'
import type { LiveChannel } from './liveChannel'
import type { SyncRunner } from './runner'
import type { ViewStore } from './view'

const TEN_MINUTES = 10 * 60 * 1000
const AFTER_WRITE_MS = 1500

const wroteSynced = (record: RunRecord) =>
  record.status === 'ok' &&
  !record.effects.includes('sync') &&
  record.tables.some((table) => isSynced(table))

export function startTriggers(
  device: WebDevice,
  store: ViewStore,
  runner: SyncRunner,
  live: LiveChannel,
  askVersion: () => Promise<void>,
): () => void {
  const { auto, autoAfter } = runner
  let writes: ReturnType<typeof setTimeout> | undefined

  /** Never while a review is in progress on this device: its end syncs. */
  function afterWrite() {
    if (!live.open) return
    clearTimeout(writes)
    writes = setTimeout(() => {
      void device.bus
        .query('review.session.state.get', {})
        .then((session) => {
          if (!session?.inProgress) autoAfter(true)
        })
        .catch(() => {})
    }, AFTER_WRITE_MS)
  }

  // Only when the last sync is as old as the timer's: an Alt-Tab away isn't a reason.
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return
    if (store.get().localNetwork) void afterAccess()
    const last = store.get().lastSyncedAt
    if (last === null || Date.now() - last >= TEN_MINUTES) void auto()
  }
  const onOnline = () => {
    void auto()
    void askVersion()
    live.reopen()
  }
  async function afterAccess() {
    const localNetwork = await closedLocalNetwork()
    store.set({ localNetwork })
    if (!localNetwork) await auto()
  }
  const onOffline = () => store.set({ state: 'offline', localNetwork: null })
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  const timer = setInterval(() => {
    if (!live.open) void auto()
  }, TEN_MINUTES)
  const stopRuns = device.bus.onRun((record) => {
    if (record.status !== 'ok') return
    // A proposal applied or rejected reaches the AI or MCP client at once, so it never
    // builds on one already dealt with. After the run under way: it may have pushed before.
    if (record.effects.includes('syncAfter')) autoAfter()
    else if (wroteSynced(record)) afterWrite()
    if (record.effects.includes('liveSync')) void live.update()
  })
  void auto()
  void askVersion()
  live.start()
  return () => {
    live.stop()
    clearTimeout(writes)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    clearInterval(timer)
    stopRuns()
  }
}
