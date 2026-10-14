import {
  createHlcClock,
  knownTimeZone,
  projections,
  type RebuildProgress,
  type DeviceStore,
  type IdGenerator,
  type JsonValue,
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
  historyEntryKey,
  UNDO_HISTORY,
  type Bus,
  type HistoryStamp,
  type ConfirmationRequest,
} from './bus.ts'
import type { Services } from './define.ts'
import { reviewInProgress } from './review/load.ts'
import { createSettingsReader } from './settings/read.ts'
import { createSyncLock } from './syncLock.ts'

export interface DeviceOptions {
  /** Synced data and the sync outbox (Dexie on web, SQLite on mobile, memory in tests). */
  store: DeviceStore
  /** Device-only data (sessions, local settings). */
  localStore: Store
  server: SyncServer
  deviceId: string
  /** Backs `ctx.ids` (UUIDv7 on real devices). */
  ids: IdGenerator
  /** Event and run ids. */
  eventIds: IdGenerator
  /** Sync's own ids (summaries, backups). */
  syncIds: IdGenerator
  now: () => number
  /** The device's IANA time zone; one this runtime can't resolve counts as UTC. */
  timeZone: () => string
  /** The last HLC timestamp stored on this device (see `prepareStores`), so the clock carries on. */
  lastHlc?: string
  /** The undo history the device kept (see `prepareStores`), so undo outlives a reload. */
  undoHistory?: JsonValue | undefined
  services?: Services
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  /** Where a failing `onRun` listener's error goes (see `BusOptions.onListenerError`). */
  onListenerError?: (error: unknown) => void
  /** Sync batch sizes, and the files uploaded before a push (see `SyncEngineOptions`). */
  sync?: Pick<SyncEngineOptions, 'pushBatch' | 'overwritePart' | 'files' | 'onProgress'>
}

export interface Device {
  bus: Bus
  sync: SyncEngine
  syncLock: ReturnType<typeof createSyncLock>
}

/**
 * What a device does with its stores before `createDevice`: rebuilds the projections an app
 * update changed (their `version` differs from what the tables were built with, or they're new),
 * reporting progress for a "rebuilding your library" screen, and finds where its clock carries on
 * (the last HLC timestamp stored), and the undo history it kept.
 */
export async function prepareStores(
  store: DeviceStore,
  localStore: Store,
  options: { onProgress?: (progress: RebuildProgress) => void } = {},
): Promise<{ lastHlc: string | undefined; undoHistory: JsonValue | undefined }> {
  for (const each of [store, localStore]) {
    const built = await each.projectionVersions()
    const outdated = projections
      .filter((projection) => built[projection.name] !== projection.version)
      .map((projection) => projection.name)
    if (outdated.length > 0) await each.rebuildProjections(outdated, options)
  }
  const stored = [await store.lastHlc(), await localStore.lastHlc()].filter(
    (hlc) => hlc !== undefined,
  )
  const stamp: HistoryStamp = {
    synced: (await store.lastHlc()) ?? null,
    local: (await localStore.lastHlc()) ?? null,
  }
  return { lastHlc: stored.toSorted().at(-1), undoHistory: await keptHistory(store, stamp) }
}

/**
 * The undo history the device kept, if it still matches the stores: saved after the newest
 * change in each (its stamps are the stores' newest events), else none, as a restart always
 * did before; either way with the stores' stamps, for the bus to carry on from. Step keys the
 * index lists but the kept stacks don't use (from a save cut short) are removed.
 */
async function keptHistory(store: DeviceStore, stamp: HistoryStamp): Promise<JsonValue> {
  const index = (await store.meta(UNDO_HISTORY)) as
    | { v: number; hlc: HistoryStamp | null; keys: string[]; undo: string[]; redo: string[] }
    | undefined
  const valid =
    index?.hlc != null && index.hlc.synced === stamp.synced && index.hlc.local === stamp.local
  const used = new Set(valid ? [...index.undo, ...index.redo] : [])
  const read = async (runIds: string[]) => {
    const entries: JsonValue[] = []
    for (const runId of runIds) {
      const entry = await store.meta(historyEntryKey(runId))
      if (entry !== undefined) entries.push(entry)
    }
    return entries
  }
  const kept = {
    v: index?.v ?? 0,
    hlc: { ...stamp },
    keys: [...used],
    undo: valid ? await read(index.undo) : [],
    redo: valid ? await read(index.redo) : [],
  }
  for (const runId of Array.isArray(index?.keys) ? index.keys : []) {
    if (!used.has(runId)) await store.setMeta(historyEntryKey(runId), undefined)
  }
  if (index && !valid) await store.setMeta(UNDO_HISTORY, undefined)
  return kept
}

/**
 * Brings a device up on its stores: the bus, the sync lock and the sync engine, wired together.
 * Nothing is kept in memory that the stores don't hold, so this is also how a device restarts.
 */
export function createDevice(options: DeviceOptions): Device {
  const { store, localStore, deviceId, now } = options
  // An unknown zone counts as UTC, rather than failing every run that does study-day maths.
  const timeZone = () => knownTimeZone(options.timeZone())
  const syncLock = createSyncLock()
  const clock = createHlcClock({
    node: deviceId,
    now,
    ...(options.lastHlc ? { last: options.lastHlc } : {}),
  })
  const services: Services = { ...options.services }
  let sync: SyncEngine | undefined
  const busOptions = {
    store,
    localStore,
    deviceId,
    clock,
    ids: options.ids,
    eventIds: options.eventIds,
    epoch: () => sync?.epoch() ?? 'unsynced',
    now,
    timeZone,
    syncLock,
    services,
    ...(options.confirm ? { confirm: options.confirm } : {}),
    ...(options.onListenerError ? { onListenerError: options.onListenerError } : {}),
  }
  // The device's own bus keeps its undo history (a replaying one has none to keep).
  const bus = createBus({
    ...busOptions,
    keepHistory: true,
    ...(options.undoHistory ? { undoHistory: options.undoHistory } : {}),
  })
  sync = createSyncEngine({
    store,
    server: options.server,
    replayerFor: (scratch) => createBus({ ...busOptions, store: scratch }),
    lock: syncLock,
    clock,
    autoRebase: async () =>
      (await bus.query('settings.get', { section: 'sync' }))['sync.autoRebase'] === true,
    isReviewing: () =>
      reviewInProgress(localStore, createSettingsReader(store, localStore), now(), timeZone()),
    // Before a rewrite, so a restart during it finds no history; after, for steps that came
    // in between (a reset doesn't hold the sync lock).
    beforeRewrite: () => bus.clearHistory(),
    onRebased: () => void bus.clearHistory(),
    now,
    ids: options.syncIds,
    ...options.sync,
  })
  services.sync = sync
  return { bus, sync, syncLock }
}
