import type { Bus, UiService } from '@keiko/commands'
import { createDevice, prepareStores, type Device } from '@keiko/commands/device'
import { createUuidV7Ids, type RebuildProgress } from '@keiko/core'
import { SyncHttpError, type SyncServer } from '@keiko/data'
import { openDexieStore, type DexieStore } from '@keiko/store-dexie'

/** The device as the app runs it: the bus and sync engine over its two IndexedDB stores. */
export interface WebDevice extends Device {
  bus: Bus
  /** Synced data and the sync outbox. */
  store: DexieStore
  /** Device-only data (sessions, local settings). */
  localStore: DexieStore
}

/** Until sign-in (W3), every sync request is refused as an unsigned one would be. */
const now = () => Date.now()

const refuse = () => Promise.reject(new SyncHttpError(401, 'Sign in to sync'))
const signedOut: SyncServer = { pull: refuse, push: refuse, overwrite: refuse }

/**
 * Opens the device's stores, rebuilds what an app update changed (reporting progress), and
 * brings up the bus. The device id is made on the first start and kept with the device's data.
 */
export async function startDevice(options: {
  ui: UiService
  onProgress: (progress: RebuildProgress) => void
}): Promise<WebDevice> {
  const store = await openDexieStore({ name: 'keiko' })
  const localStore = await openDexieStore({ name: 'keiko-local' })
  const { lastHlc } = await prepareStores(store, localStore, { onProgress: options.onProgress })
  let deviceId = (await localStore.meta('deviceId')) as string | undefined
  if (!deviceId) {
    deviceId = createUuidV7Ids().next()
    await localStore.setMeta('deviceId', deviceId)
  }
  const device = createDevice({
    store,
    localStore,
    server: signedOut,
    deviceId,
    ids: createUuidV7Ids({ now }),
    eventIds: createUuidV7Ids({ now }),
    syncIds: createUuidV7Ids({ now }),
    now,
    timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(lastHlc ? { lastHlc } : {}),
    services: { ui: options.ui },
  })
  return { ...device, store, localStore }
}
