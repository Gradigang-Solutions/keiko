import type { WebDevice } from '../device'
import { askForLocalNetwork } from '../native/localNetwork'
import { createDailyVersion } from './dailyVersion'
import { keepRefusal } from './keptRefusal'
import { createLiveChannel } from './liveChannel'
import { createSyncRunner } from './runner'
import { startTriggers } from './triggers'
import { createViewStore, type SyncView } from './view'

export function createSyncController(device: WebDevice, signedIn: () => Promise<boolean>) {
  const store = createViewStore()
  const { set } = store
  keepRefusal(device.library.id, store)
  device.onSyncProgress((progress) => set({ progress }))
  device.files.onDownload((media) => set({ media: media.done < media.total ? media : null }))
  const runner = createSyncRunner(device, store, signedIn, accountChanged)
  const askVersion = createDailyVersion(store, signedIn)
  const live = createLiveChannel(device, signedIn, () => runner.autoAfter(true))

  async function accountChanged() {
    const account = await signedIn()
    set({
      expired: false,
      state: account ? 'idle' : 'signedOut',
      ...(account ? {} : { behind: null, outdated: false }),
    })
    await live.update()
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    start: () => startTriggers(device, store, runner, live, askVersion),
    async syncNow(options: Parameters<typeof runner.syncNow>[0] = {}) {
      if (options.asked) await askForLocalNetwork()
      await runner.syncNow(options)
    },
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
