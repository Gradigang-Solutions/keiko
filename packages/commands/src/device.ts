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
import {
  createBus,
  loadUndoHistory,
  type Bus,
  type ConfirmationRequest,
  type KeptHistory,
} from './bus.ts'
import { createAnswers } from './ai/answers.ts'
import { agentTools } from './ai/tools.ts'
import type { Services } from './define.ts'

export interface DeviceOptions {
  /** The library (SQLite on web and mobile, in memory in tests). */
  store: Store
  server: SyncServer
  deviceId: string
  /** Backs `ctx.ids` (UUIDv7 on real devices). */
  ids: IdGenerator
  /** Run ids. */
  runIds: IdGenerator
  /** Sync's own ids (uploads). */
  syncIds: IdGenerator
  now: () => number
  /** The device's IANA time zone; one this runtime can't resolve counts as UTC. */
  timeZone: () => string
  /** The last HLC timestamp stored on this device (see `prepareStore`), so the clock carries on. */
  lastHlc?: string
  /** The undo history the device kept (see `prepareStore`), so undo outlives a reload. */
  undoHistory?: KeptHistory
  services?: Services
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Where a failing `onRun` listener's error goes (see `BusOptions.onListenerError`). */
  onListenerError?: (error: unknown) => void
  /** Sync batch sizes, the files uploaded before a push, the backups kept before a replace. */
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
 * What a device does with its library before `createDevice`: computes the derived tables again
 * when an app update changed how they're computed (`DERIVED_VERSION`), reporting progress for a
 * "rebuilding your library" screen, and reads where its clock carries on and the undo history it
 * kept.
 */
export async function prepareStore(
  store: Store,
  options: { onProgress?: (progress: RebuildProgress) => void } = {},
): Promise<{ lastHlc: string | undefined; undoHistory: KeptHistory }> {
  if ((await store.derivedVersion()) !== DERIVED_VERSION) await store.rebuildDerived(options)
  return { lastHlc: await store.lastHlc(), undoHistory: await loadUndoHistory(store) }
}

/**
 * Brings a device up on its library: the bus and the sync engine, wired together. Nothing is
 * kept in memory that the library doesn't hold, so this is also how a device restarts.
 */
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
    // The library was replaced: the undo history refers to the one it was.
    onReplaced: () => bus.clearHistory(),
    ...options.sync,
  })
  services.sync = sync
  services.answers ??= createAnswers()
  services.agentTools = (tools) => agentTools(bus, tools)
  return { bus, sync }
}
