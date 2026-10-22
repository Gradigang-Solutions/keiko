import type { WebDevice } from '@/lib/device/types'
import { createLiveChannel } from './liveChannel'
import { createSyncRunner } from './runner'
import { startTriggers } from './triggers'
import { createViewStore, type SyncView } from './view'

export function createSyncController(device: WebDevice, signedIn: () => Promise<boolean>) {
  const store = createViewStore()
  const { set } = store
  device.onSyncProgress((progress) => set({ progress }))
  device.files.onDownload((media) => set({ media: media.done < media.total ? media : null }))
  const runner = createSyncRunner(device, store, signedIn, accountChanged)
  const live = createLiveChannel(device, signedIn, () => runner.autoAfter(true))

  async function accountChanged() {
    set({ expired: false, state: (await signedIn()) ? 'idle' : 'signedOut' })
    await live.update()
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    start: () => startTriggers(device, store, runner, live),
    syncNow: runner.syncNow,
    refresh: runner.refresh,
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
