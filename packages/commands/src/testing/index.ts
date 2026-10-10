import { createHlcClock, createSequentialIds, type Store } from '@keiko/core'
import { createMemoryStore } from '@keiko/data'
import { createBus, type Bus, type ConfirmationRequest, type RunRecord } from '../bus.ts'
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
}

export interface TestAppOptions {
  /** Wall-clock start, ms. Defaults to Monday 5 January 2026, 09:00 UTC. */
  start?: number
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Defaults to Europe/Paris. */
  timeZone?: string
}

/** The real bus over in-memory stores, with a manual clock and sequential ids. */
export function createTestApp(options: TestAppOptions = {}): TestApp {
  let time = options.start ?? Date.UTC(2026, 0, 5, 9)
  const now = () => time
  const store = createMemoryStore()
  const localStore = createMemoryStore()
  const syncLock = createSyncLock()
  const files = createFakeFiles()
  const bus = createBus({
    store,
    localStore,
    deviceId: 'device-test',
    clock: createHlcClock({ node: 'device-test', now }),
    ids: createSequentialIds('id'),
    eventIds: createSequentialIds('ev'),
    epoch: () => 'epoch-test',
    now,
    timeZone: () => options.timeZone ?? 'Europe/Paris',
    syncLock,
    services: { blobs: files.blobs, documents: files.documents },
    ...(options.confirm ? { confirm: options.confirm } : {}),
  })
  const runs: RunRecord[] = []
  bus.onRun((record) => runs.push(record))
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
  }
}
