import {
  createHlcClock,
  DERIVED_VERSION,
  knownTimeZone,
  type IdGenerator,
  type RebuildProgress,
  type Store,
} from '@keiko/core'
import {
  createSyncEngine,
  type SyncEngine,
  type SyncEngineOptions,
  type SyncServer,
} from '@keiko/data'
import { createBus, type Bus, type ConfirmationRequest } from './bus.ts'
import { loadUndoHistory, type KeptHistory } from './history.ts'
import { createAnswers } from './ai/answers.ts'
import { agentTools } from './ai/tools.ts'
import type { Services } from './services.ts'

export interface DeviceOptions {
  store: Store
  server: SyncServer
  deviceId: string
  ids: IdGenerator
  runIds: IdGenerator
  syncIds: IdGenerator
  now: () => number
  timeZone: () => string
  lastHlc?: string
  undoHistory?: KeptHistory
  services?: Services
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  onListenerError?: (error: unknown) => void
  sync?: Pick<
    SyncEngineOptions,
    'pushBytes' | 'uploadBytes' | 'mergeRows' | 'largeDownload' | 'files' | 'onProgress' | 'backup'
  >
}

export interface Device {
  bus: Bus
  sync: SyncEngine
}

/**
 * Before `createDevice`: recomputes the derived tables when an app update changed how they're
 * computed (`DERIVED_VERSION`), and reads where the clock carries on and the kept undo history.
 */
export async function prepareStore(
  store: Store,
  options: { onProgress?: (progress: RebuildProgress) => void } = {},
): Promise<{ lastHlc: string | undefined; undoHistory: KeptHistory }> {
  if ((await store.derivedVersion()) !== DERIVED_VERSION) await store.rebuildDerived(options)
  return { lastHlc: await store.lastHlc(), undoHistory: await loadUndoHistory(store) }
}

/** Nothing lives in memory that the library doesn't hold: this is also how a device restarts. */
export function createDevice(options: DeviceOptions): Device {
  const { store, deviceId, now } = options
  // An unknown zone counts as UTC, rather than failing every run that does study-day maths.
  const timeZone = () => knownTimeZone(options.timeZone())
  const clock = createHlcClock({
    node: deviceId,
    now,
    ...(options.lastHlc ? { last: options.lastHlc } : {}),
  })
  const services: Services = { ...options.services }
  const bus = createBus({
    store,
    deviceId,
    clock,
    ids: options.ids,
    runIds: options.runIds,
    now,
    timeZone,
    services,
    undoHistory: options.undoHistory ?? { undo: [], redo: [] },
    ...(options.confirm ? { confirm: options.confirm } : {}),
    ...(options.onListenerError ? { onListenerError: options.onListenerError } : {}),
  })
  const sync = createSyncEngine({
    store,
    server: options.server,
    clock,
    now,
    ids: options.syncIds,
    // The undo history refers to the library that was replaced.
    onReplaced: () => bus.clearHistory(),
    ...options.sync,
  })
  services.sync = sync
  services.answers ??= createAnswers()
  services.agentTools = (tools) => agentTools(bus, tools)
  return { bus, sync }
}
