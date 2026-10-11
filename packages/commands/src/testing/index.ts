import { createSequentialIds, type DeviceStore, type Store } from '@keiko/core'
import {
  createMemoryStore,
  createMemorySyncServer,
  reopenMemoryStore,
  type MemorySyncServer,
  type SyncEngine,
} from '@keiko/data'
import type { Bus, ConfirmationRequest, RunRecord } from '../bus.ts'
import { createDevice, prepareStores } from '../device.ts'
import type { createSyncLock } from '../syncLock.ts'

/** In-memory stand-ins for blob storage and PDF text extraction. */
export function createFakeFiles() {
  const documents = new Map<string, string[]>()
  return {
    /** "Uploads" a document: its blob id and the text of each page. */
    upload(blobId: string, pages: string[] = []) {
      documents.set(blobId, pages)
    },
    blobs: { has: async (blobId: string) => documents.has(blobId) },
    documents: { pages: async (blobId: string) => documents.get(blobId) ?? [] },
  }
}

export interface TestApp {
  bus: Bus
  store: DeviceStore
  localStore: Store
  syncLock: ReturnType<typeof createSyncLock>
  clock: { now(): number; advance(ms: number): void }
  /** Every run reported by the bus, in order. */
  runs: RunRecord[]
  files: ReturnType<typeof createFakeFiles>
  sync: SyncEngine
  server: MemorySyncServer
  /** How to bring the same device back up (used by `restart`). */
  restartOptions: TestAppOptions & {
    deviceId: string
    server: MemorySyncServer
    stores: { store: DeviceStore; localStore: Store }
    restarts: number
  }
}

export interface TestAppOptions {
  /** Wall-clock start, ms. Defaults to Monday 5 January 2026, 09:00 UTC. */
  start?: number
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Defaults to Europe/Paris. */
  timeZone?: string
  /** Share one server between several test apps to simulate devices of one user. */
  server?: MemorySyncServer
  /** Also prefixes generated ids, so devices never mint the same id. */
  deviceId?: string
  userId?: string
  /** Reuse a device's storage (see `restart`). */
  stores?: { store: DeviceStore; localStore: Store }
  /** Prefix for generated ids; defaults to the device id. */
  idPrefix?: string
  /** Last HLC timestamp the device stored, so its clock carries on after it. */
  lastHlc?: string
  /** How many times this device has restarted (numbers the ids of each restart). */
  restarts?: number
  /** Where a failing `onRun` listener's error goes. */
  onListenerError?: (error: unknown) => void
}

/**
 * A device as the apps bring one up (`createDevice`), on in-memory stores, with a manual clock,
 * sequential ids and an in-memory sync server.
 */
export function createTestApp(options: TestAppOptions = {}): TestApp {
  let time = options.start ?? Date.UTC(2026, 0, 5, 9)
  const now = () => time
  const deviceId = options.deviceId ?? 'device-test'
  const prefix = options.idPrefix ?? (options.deviceId ? `${options.deviceId}-` : '')
  const store = options.stores?.store ?? createMemoryStore()
  const localStore = options.stores?.localStore ?? createMemoryStore()
  const files = createFakeFiles()
  const server = options.server ?? createMemorySyncServer()
  const { bus, sync, syncLock } = createDevice({
    store,
    localStore,
    server: server.forUser(options.userId ?? 'user-test'),
    deviceId,
    ids: createSequentialIds(`${prefix}id`),
    eventIds: createSequentialIds(`${prefix}ev`),
    syncIds: createSequentialIds(`${prefix}sync`),
    now,
    timeZone: () => options.timeZone ?? 'Europe/Paris',
    services: { blobs: files.blobs, documents: files.documents },
    ...(options.lastHlc ? { lastHlc: options.lastHlc } : {}),
    ...(options.confirm ? { confirm: options.confirm } : {}),
    ...(options.onListenerError ? { onListenerError: options.onListenerError } : {}),
  })
  const runs: RunRecord[] = []
  bus.onRun((record) => runs.push(record))
  const { start: _start, ...lasting } = options
  return {
    bus,
    store,
    localStore,
    syncLock,
    clock: {
      now,
      advance(ms) {
        time += ms
      },
    },
    runs,
    files,
    sync,
    server,
    restartOptions: {
      ...lasting,
      stores: { store, localStore },
      deviceId,
      server,
      restarts: options.restarts ?? 0,
    },
  }
}

/**
 * The same device after the app restarts (`createDevice` on the stores it left; nothing kept in
 * memory). Each restart's fresh ids get their own prefix; real devices use UUIDs.
 */
export async function restart(app: TestApp): Promise<TestApp> {
  const { restartOptions } = app
  // Opened again, like a database after a restart: only what the stores persist carries over.
  const store = reopenMemoryStore(restartOptions.stores.store)
  const localStore = reopenMemoryStore(restartOptions.stores.localStore)
  const { lastHlc } = await prepareStores(store, localStore)
  const restarts = restartOptions.restarts + 1
  return createTestApp({
    ...restartOptions,
    stores: { store, localStore },
    start: app.clock.now(),
    restarts,
    idPrefix: `${restartOptions.deviceId}-r${restarts}-`,
    ...(lastHlc ? { lastHlc } : {}),
  })
}
