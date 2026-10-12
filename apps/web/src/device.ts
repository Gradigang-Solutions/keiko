import type { Bus, UiService } from '@keiko/commands'
import { createDevice, prepareStores, type Device } from '@keiko/commands/device'
import { createUuidV7Ids, type RebuildProgress } from '@keiko/core'
import { SyncHttpError, type SyncServer } from '@keiko/data'
import { openDexieStore, type DexieStore } from '@keiko/store-dexie'
import { libraryDatabases, openRegistry, type Library, type Registry } from './libraries'

/** The device as the app runs it: the bus and sync engine over the open library's stores. */
export interface WebDevice extends Device {
  bus: Bus
  /** Synced data and the sync outbox. */
  store: DexieStore
  /** Device-only data (sessions, local settings). */
  localStore: DexieStore
  deviceId: string
  /** The library open (see `libraries.ts`), and the registry of this browser's libraries. */
  library: Library
  registry: Registry
}

/** Until sign-in (W3), every sync request is refused as an unsigned one would be. */
const now = () => Date.now()

const refuse = () => Promise.reject(new SyncHttpError(401, 'Sign in to sync'))
const signedOut: SyncServer = { pull: refuse, push: refuse, overwrite: refuse }

/**
 * Opens the open library's stores (see `libraries.ts`), rebuilds what an app update changed
 * (reporting progress), and brings up the bus.
 */
export async function startDevice(options: {
  ui: UiService
  onProgress: (progress: RebuildProgress) => void
}): Promise<WebDevice> {
  const registry = await openRegistry()
  const { deviceId, open: library } = registry
  const names = libraryDatabases(library)
  const store = await openDexieStore({ name: names.store })
  const localStore = await openDexieStore({ name: names.local })
  const { lastHlc } = await prepareStores(store, localStore, { onProgress: options.onProgress })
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
  return { ...device, store, localStore, deviceId, library, registry }
}
