import { createHlcClock, createSequentialIds, type Store } from '@keiko/core'
import {
  createMemoryStore,
  createMemorySyncServer,
  createSyncEngine,
  type MemorySyncServer,
  type SyncEngine,
} from '@keiko/data'
import {
  createBus,
  type Bus,
  type BusOptions,
  type ConfirmationRequest,
  type RunRecord,
} from '../bus.ts'
import type { Services } from '../define.ts'
import { reviewInProgress } from '../review/load.ts'
import { createSettingsReader } from '../settings/read.ts'
import { createSyncLock } from '../syncLock.ts'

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
  store: Store
  localStore: Store
  syncLock: ReturnType<typeof createSyncLock>
  clock: { now(): number; advance(ms: number): void }
  /** Every run reported by the bus, in order. */
  runs: RunRecord[]
  files: ReturnType<typeof createFakeFiles>
  sync: SyncEngine
  server: MemorySyncServer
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
}

/**
 * The real bus over in-memory stores, with a manual clock, sequential ids and a sync engine
 * talking to an in-memory server.
 */
export function createTestApp(options: TestAppOptions = {}): TestApp {
  let time = options.start ?? Date.UTC(2026, 0, 5, 9)
  const now = () => time
  const timeZone = () => options.timeZone ?? 'Europe/Paris'
  const deviceId = options.deviceId ?? 'device-test'
  const prefix = options.deviceId ? `${options.deviceId}-` : ''
  const store = createMemoryStore()
  const localStore = createMemoryStore()
  const syncLock = createSyncLock()
  const files = createFakeFiles()
  const server = options.server ?? createMemorySyncServer()
  const clock = createHlcClock({ node: deviceId, now })
  const services: Services = { blobs: files.blobs, documents: files.documents }
  let engine: SyncEngine | undefined

  const busOptions: BusOptions = {
    store,
    localStore,
    deviceId,
    clock,
    ids: createSequentialIds(`${prefix}id`),
    eventIds: createSequentialIds(`${prefix}ev`),
    epoch: () => engine?.epoch() ?? 'unsynced',
    now,
    timeZone,
    syncLock,
    services,
    ...(options.confirm ? { confirm: options.confirm } : {}),
  }
  const bus = createBus(busOptions)
  engine = createSyncEngine({
    store,
    server: server.forUser(options.userId ?? 'user-test'),
    replayerFor: (scratch) => createBus({ ...busOptions, store: scratch }),
    lock: syncLock,
    clock,
    autoRebase: async () =>
      (await bus.query('settings.get', { section: 'sync' }))['sync.autoRebase'] === true,
    isReviewing: async () =>
      reviewInProgress(localStore, createSettingsReader(store, localStore), now(), timeZone()),
    onRebased: () => bus.clearHistory(),
    now,
    ids: createSequentialIds(`${prefix}sync`),
  })
  services.sync = engine

  const runs: RunRecord[] = []
  bus.onRun((record) => {
    runs.push(record)
    if (record.hlc && record.timeZone) {
      engine.record({ ...record, hlc: record.hlc, timeZone: record.timeZone })
    }
  })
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
    sync: engine,
    server,
  }
}
