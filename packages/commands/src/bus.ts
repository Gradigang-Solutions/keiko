import {
  createKeyedIds,
  redirectIds,
  returnedIdRedirects,
  type KeyedIds,
  eventCatalog,
  type Actor,
  type HlcClock,
  type IdGenerator,
  type JsonValue,
  type KeikoEvent,
  type DeviceStore,
  type ReadTables,
  type Store,
  type TransactionOptions,
  OUTBOX_FORMAT,
  reportError,
  type Transaction,
} from '@keiko/core'
import { isExternal, isHiddenFrom } from './actors.ts'
import type {
  AnyCommand,
  AnyQuery,
  AvailabilityContext,
  CommandContext,
  CommandInfo,
  CommandStore,
  LongRun,
  PrepareContext,
  Progress,
  QueryContext,
  Services,
  Signal,
  UndoHistory,
} from './define.ts'
import { CommandError } from './errors.ts'
import {
  commands as registeredCommands,
  queries as registeredQueries,
  type CommandId,
  type CommandMap,
  type QueryId,
  type QueryMap,
} from './registry.ts'
import { writeProposal } from './proposal/commands.ts'
import { createSettingsReader } from './settings/read.ts'
import { lockedWhileSyncing, type SyncLock } from './syncLock.ts'
import { validateParams } from './validate.ts'

/** Which store a command writes to. */
export type Target = 'synced' | 'local' | 'none'

export interface ExecuteOptions {
  /** Who is calling. Defaults to `user`. */
  actor?: Actor
  /** The user already confirmed this destructive command in the interface. */
  confirmed?: boolean
  signal?: Signal
  onProgress?: (progress: Progress) => void
}

export interface QueryOptions {
  actor?: Actor
  /**
   * Read through these instead of the device's stores: views of them, such as ones that record
   * which tables a query reads so an interface can run it again when those change.
   */
  reads?: { store: ReadTables; local: ReadTables }
}

export interface ConfirmationRequest {
  commandId: string
  params: unknown
  actor: Actor
}

/**
 * A top-level command while it runs, for an interface's activity cue: once when it starts, on each
 * progress it reports, and once when it ends (`done`), however it ends. `key` tells runs apart.
 */
export interface Activity {
  key: number
  commandId: string
  actor: Actor
  progress: Progress | null
  done: boolean
}

/** One command run, as reported to `onRun` listeners: the logging and sync outbox feed. */
export interface RunRecord {
  runId: string
  commandId: string
  actor: Actor
  params: unknown
  target: Target
  status: 'ok' | 'rejected' | 'failed'
  error?: { code: string; message: string }
  /** HLC timestamp and time zone of the run; absent when it was rejected before running. */
  hlc?: string
  timeZone?: string
  /** Ids the run took from `ctx.ids`, by key, so a replay gets the same id for the same thing. */
  ids: Readonly<Record<string, string>>
  events: readonly KeikoEvent[]
  durationMs: number
  /** For an undo: the run it reverted. */
  undoOf?: string
  /** For an AI/MCP call that became a proposal: the call's options, so a replay does the same. */
  proposal?: CallOptions
}

export interface BusOptions {
  /** Synced data, with the sync outbox. */
  store: DeviceStore
  /** Device-local data (L commands). Never synced. */
  localStore: Store
  deviceId: string
  clock: HlcClock
  /** Backs `ctx.ids`. */
  ids: IdGenerator
  /** Event and run ids. Kept apart from `ids` so replays don't shift recorded ids. */
  eventIds: IdGenerator
  /** Current history generation (sync.md §8). */
  epoch?: () => string
  /** Wall clock for durations and query time; never reaches commands. */
  now?: () => number
  /** IANA time zone of the device. Read once per run and recorded, so replays use the same one. */
  timeZone?: () => string
  syncLock?: SyncLock
  /** Asks the user to confirm a destructive (D) command. Without it, D commands need `confirmed`. */
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  services?: Services
  commands?: readonly AnyCommand[]
  queries?: readonly AnyQuery[]
  undoLimit?: number
  /**
   * Keep the undo history in the device store's meta (`UNDO_HISTORY`, never synced), so it outlives a reload:
   * the device's own bus does, a replaying one doesn't. `undoHistory` is what was kept.
   */
  keepHistory?: boolean
  undoHistory?: JsonValue | undefined
  /**
   * Where an `onRun` listener's error goes. By default it's logged (`reportError`): the run
   * stands, and its caller never sees the error. A host that wants to fail hard passes its own.
   */
  onListenerError?: (error: unknown) => void
}

type ExecuteArgs<P> = undefined extends P
  ? [params?: P, options?: ExecuteOptions]
  : [params: P, options?: ExecuteOptions]
type QueryArgs<P> = undefined extends P
  ? [params?: P, options?: QueryOptions]
  : [params: P, options?: QueryOptions]

/** A pending command as the sync engine stores it: what a deterministic replay needs. */
export interface ReplayRecord {
  runId: string
  commandId: string
  actor: Actor
  params: unknown
  hlc: string
  /** The device's wall-clock time of the run (`ctx.clock.now()`), kept for replays. */
  at: number
  timeZone: string
  ids: Readonly<Record<string, string>>
  events: readonly KeikoEvent[]
  undoOf?: string
  proposal?: CallOptions
  /** What the command's `prepare` returned: a replay uses it, never calling `prepare` again. */
  prepared?: JsonValue
}

export type ReplayOutcome =
  | { ok: true; events: KeikoEvent[] }
  | { ok: false; error: { code: string; message: string; issues: readonly string[] } }

/** What AI and MCP adapters get back from `bus.call`. */
export type CallOutcome =
  | { status: 'done'; result: unknown }
  /** A P command from AI/MCP: stored as a proposal item for the user to accept. */
  | { status: 'proposed'; proposalId: string; itemId: string }

export interface CallOptions {
  /** Add to this pending proposal instead of starting a new one (one proposal per AI turn). */
  proposalId?: string
  chatId?: string
  /** The caller's id for this call: a retry with the same one doesn't propose the change twice. */
  requestId?: string
}

export interface Bus {
  execute<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<CommandMap[K]['result']>
  /** Runs validation through execute in a rolled-back transaction; returns the would-be events. */
  preview<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<{ result: CommandMap[K]['result']; events: KeikoEvent[] }>
  query<K extends QueryId>(
    id: K,
    ...args: QueryArgs<QueryMap[K]['params']>
  ): Promise<QueryMap[K]['result']>
  /**
   * For AI and MCP adapters, which call commands by id with untyped params. Data-changing (P)
   * commands are validated and previewed, then proposed to the user rather than run.
   */
  call(
    actor: 'ai' | 'mcp',
    id: string,
    params: unknown,
    options?: CallOptions,
  ): Promise<CallOutcome>
  onRun(listener: (record: RunRecord) => void): () => void
  /** Top-level commands as they start, progress and end (previews and replays aren't reported). */
  onActivity(listener: (activity: Activity) => void): () => void
  /** Sync rebase: re-runs a pending command on the store's current state (see `ReplayRecord`). */
  replay(record: ReplayRecord): Promise<ReplayOutcome>
  /** Forgets undo/redo history (after a rebase rewrote what it refers to). */
  /** Empties the undo history; resolves once that's kept. */
  clearHistory(): Promise<void>
}

interface Step {
  def: AnyCommand
  params: unknown
  result: unknown
  events: KeikoEvent[]
}

/**
 * Where a device keeps its undo history: its device store's meta, which never syncs. The index
 * (`UNDO_HISTORY`: the run ids of both stacks) and each step under its own key.
 */
export const UNDO_HISTORY = 'undoHistory'
export const historyEntryKey = (runId: string) => `${UNDO_HISTORY}:${runId}`
const HISTORY_FORMAT = 4

/**
 * The history as `prepareStores` hands it over: the index (both stacks' run ids, the HLC they
 * match, every step key that may be stored) with the stacks' steps read.
 */
export interface KeptHistory {
  v: number
  /** The newest HLC of each store when the history was saved; null in a save cut short. */
  hlc: HistoryStamp | null
  keys: string[]
  undo: StoredEntry[]
  redo: StoredEntry[]
}

/** The newest event's HLC in each store, as the bus last left them (null: none yet). */
export interface HistoryStamp {
  synced: string | null
  local: string | null
}

/** A history entry as kept: plain data, its steps naming their command. */
type StoredEntry = Omit<HistoryEntry, 'steps'> & {
  steps: (Omit<Step, 'def'> & { commandId: string })[]
}

interface HistoryEntry {
  runId: string
  commandId: string
  params: unknown
  target: Target
  /** Undoable runs of the group (the command and the commands it called), in completion order. */
  steps: Step[]
  /** Ids the run took, by key, so a redo recreates the same things (later history refers to them). */
  ids: Readonly<Record<string, string>>
}

interface Run {
  runId: string
  /** Next position in the run: `ctx.clock.order()` and each event's `meta.index` share it. */
  order: number
  actor: Actor
  hlc: string
  /**
   * This device's wall-clock time when the run started. Not the HLC's time: that follows the
   * fastest clock among devices, and would date this device's work in the future.
   */
  at: number
  timeZone: string
  ids: ReturnType<typeof createKeyedIds>
  target: Target
  tx: Transaction | null
  steps: Step[]
  signal: Signal
  onProgress: (progress: Progress) => void
  /** What the command's `prepare` returned (see `CommandDefinition.prepare`). */
  prepared?: JsonValue
}

const NEVER_ABORTED: Signal = { aborted: false }

/**
 * Resolves in a later task, after what's queued (a worker's messages: a cancel), by a message to
 * itself where the platform has channels (a timeout waits at least 4 ms in browsers once nested).
 */
function nextTask(): Promise<void> {
  // Every platform has these; `commands` is typed without any platform's.
  const scope = globalThis as unknown as {
    setTimeout(callback: () => void, ms: number): unknown
    MessageChannel?: new () => {
      port1: {
        addEventListener(type: 'message', listener: () => void, options: { once: true }): void
        start(): void
        close(): void
      }
      port2: { postMessage(message: null): void }
    }
  }
  const Channel = scope.MessageChannel
  if (!Channel) return new Promise((resolve) => scope.setTimeout(resolve, 0))
  return new Promise((resolve) => {
    const { port1, port2 } = new Channel()
    port1.addEventListener(
      'message',
      () => {
        port1.close()
        resolve()
      },
      { once: true },
    )
    port1.start()
    port2.postMessage(null)
  })
}

/** Ids for a nested run called without an `idScope`: asking for one is a bug in the caller. */
function noIds(commandId: string): KeyedIds {
  const refuse = (): never => {
    throw new CommandError(
      'failed',
      `${commandId} was called without an idScope, so it can't create anything`,
    )
  }
  return { next: refuse, scope: refuse }
}

function targetOf(def: AnyCommand): Target {
  if (def.writes === 'none') return 'none'
  return def.flags.includes('S') ? 'synced' : 'local'
}

/**
 * The outbox entry for a synced run, written in the run's own transaction so pending commands
 * and the data they changed can never disagree. Holds what a replay needs.
 */
function enqueuePending(
  tx: Transaction,
  queue: Queue,
  run: Run,
  what: { commandId: string; params: unknown; undoOf?: string; proposal?: CallOptions },
) {
  if (tx.appended.length === 0) return
  const entry: ReplayRecord & { v: typeof OUTBOX_FORMAT } = {
    v: OUTBOX_FORMAT,
    runId: run.runId,
    commandId: what.commandId,
    actor: run.actor,
    params: what.params,
    hlc: run.hlc,
    at: run.at,
    timeZone: run.timeZone,
    ids: { ...run.ids.issued },
    events: [...tx.appended],
    ...(what.undoOf ? { undoOf: what.undoOf } : {}),
    ...(what.proposal ? { proposal: what.proposal } : {}),
    ...(run.prepared !== undefined ? { prepared: run.prepared } : {}),
  }
  queue?.(JSON.parse(JSON.stringify(entry)) as JsonValue)
}

/** Services that reach the network: never used inside a transaction (see `withoutNetwork`). */
const networkServices = ['ai', 'account', 'auth', 'backups', 'sync'] as const

/**
 * The services as a command's transaction gets them: a network one throws when used, since the
 * transaction holds the whole library meanwhile (storage.md §14, decision 2). Its calls go in
 * `prepare`.
 */
function withoutNetwork(services: Services, commandId: string): Services {
  const guarded: Services = { ...services }
  for (const name of networkServices) {
    if (!guarded[name]) continue
    ;(guarded as Record<string, unknown>)[name] = new Proxy(
      {},
      {
        get() {
          throw new CommandError(
            'failed',
            `${commandId} uses ${name} inside its transaction: that belongs in its prepare step`,
          )
        },
      },
    )
  }
  return guarded
}

/** Adds to the synced store's outbox; null for the device-local store, which never syncs. */
type Queue = ((entry: JsonValue) => void) | null

export function createBus(options: BusOptions): Bus {
  const commandList = options.commands ?? registeredCommands
  const queryList = options.queries ?? registeredQueries
  const commandsById = new Map(commandList.map((c) => [c.id, c]))
  const queriesById = new Map(queryList.map((q) => [q.id, q]))
  const commandInfo: ReadonlyMap<string, CommandInfo> = commandsById
  const now = options.now ?? (() => Date.now())
  const epoch = options.epoch ?? (() => 'epoch-0')
  const timeZone = options.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const syncLock = options.syncLock ?? { isLocked: () => false }
  const services = options.services ?? {}
  const undoLimit = options.undoLimit ?? 100
  const listeners = new Set<(record: RunRecord) => void>()
  const activityListeners = new Set<(activity: Activity) => void>()
  let activityKeys = 0
  const onListenerError = options.onListenerError ?? reportError
  const undoStack: HistoryEntry[] = []
  const redoStack: HistoryEntry[] = []

  /** An entry as stored: its steps name their command, and everything else is data. */
  const stored = (entry: HistoryEntry) =>
    JSON.parse(
      JSON.stringify({
        ...entry,
        steps: entry.steps.map(({ def, ...step }) => ({ commandId: def.id, ...step })),
      }),
    ) as StoredEntry
  // What the device kept (`prepareStores` checked it still matches the stores): entries whose
  // commands this app doesn't know any more are left out.
  const kept = options.undoHistory as KeptHistory | undefined
  /** The steps written under their own key (`historyEntryKey`), by run. */
  const keptSteps = new Set<string>()
  /** Every step key that may be in the store: the index lists them, so a start can clean up. */
  const knownKeys = new Set<string>()
  /**
   * The HLC of the last run this bus committed events for, in each store (from what the stores
   * held at start). A saved history carries them: a start finding another newest event in either
   * store (a change whose history save never happened, a rewrite) drops it.
   */
  const committed: HistoryStamp = kept?.hlc ? { ...kept.hlc } : { synced: null, local: null }
  if (kept?.v === HISTORY_FORMAT) {
    for (const runId of kept.keys) knownKeys.add(runId)
    const revive = (entries: StoredEntry[]) =>
      entries.flatMap((entry): HistoryEntry[] => {
        keptSteps.add(entry.runId)
        const steps = entry.steps.map(({ commandId, ...step }) => ({
          ...step,
          def: commandsById.get(commandId),
        }))
        if (!commandsById.has(entry.commandId) || steps.some((step) => !step.def)) return []
        return [{ ...entry, steps: steps as Step[] }]
      })
    undoStack.push(...revive(kept.undo))
    redoStack.push(...revive(kept.redo))
  }
  /**
   * Saves the history as it is now, after the change that made it so has committed; one save
   * after another. New steps are listed in the index before they're written and written once
   * (a big one isn't written again with every grade), then the index takes the stacks and the
   * HLC they match, then steps neither stack holds are removed. A save cut short leaves an
   * index whose HLC no longer matches the stores: the next start drops it, and removes every
   * listed key it doesn't use.
   */
  let saving = Promise.resolve()
  function keepHistory(): Promise<void> {
    if (!options.keepHistory) return saving
    const entries = [...undoStack, ...redoStack]
    const index = {
      v: HISTORY_FORMAT,
      hlc: { ...committed },
      undo: undoStack.map((entry) => entry.runId),
      redo: redoStack.map((entry) => entry.runId),
    }
    const { store } = options
    saving = saving
      .then(async () => {
        const fresh = entries.filter((entry) => !keptSteps.has(entry.runId))
        if (fresh.length > 0) {
          for (const entry of fresh) knownKeys.add(entry.runId)
          // Listed first (with the stacks as last saved, which no longer match): a write cut
          // short leaves nothing unlisted.
          await store.setMeta(UNDO_HISTORY, { ...index, hlc: null, keys: [...knownKeys] })
          for (const entry of fresh) {
            await store.setMeta(historyEntryKey(entry.runId), stored(entry) as unknown as JsonValue)
            keptSteps.add(entry.runId)
          }
        }
        await store.setMeta(UNDO_HISTORY, { ...index, keys: [...knownKeys] })
        const live = new Set(entries.map((entry) => entry.runId))
        for (const runId of [...knownKeys].filter((id) => !live.has(id))) {
          await store.setMeta(historyEntryKey(runId), undefined)
          keptSteps.delete(runId)
          knownKeys.delete(runId)
        }
      })
      .catch((error: unknown) => onListenerError(error))
    return saving
  }

  const committedSettings = createSettingsReader(options.store, options.localStore)

  /**
   * A transaction on the store a target writes to; synced ones can queue an outbox entry. With a
   * run, its projections report their progress to it and stop when it's cancelled: the whole
   * transaction rolls back, and the caller gets `cancelled`. A run cancelled by the time its
   * command returns rolls back too, so a cancel the work didn't see in time still keeps nothing.
   */
  async function transact<R>(
    target: 'synced' | 'local',
    fn: (tx: Transaction, queue: Queue) => Promise<R>,
    txOptions: { dryRun?: boolean; run?: Run } = {},
  ) {
    const { run, ...rest } = txOptions
    const settled = async (result: R) => {
      if (run?.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
      return result
    }
    const projected: TransactionOptions = run
      ? {
          ...rest,
          run: {
            async progress(progress) {
              run.onProgress(progress)
              await nextTask()
            },
            signal: run.signal,
          },
        }
      : rest
    try {
      return await (target === 'synced'
        ? options.store.transaction(
            async (tx) => settled(await fn(tx, (entry) => tx.enqueue(entry))),
            projected,
          )
        : options.localStore.transaction(async (tx) => settled(await fn(tx, null)), projected))
    } catch (error) {
      // By name, like IdKeyError: robust if two copies of core are ever loaded.
      if (error instanceof Error && error.name === 'CancelledError') {
        throw new CommandError('cancelled', 'Cancelled')
      }
      throw error
    }
  }

  function lookup(id: string): AnyCommand {
    const def = commandsById.get(id)
    if (!def) throw new CommandError('unknownCommand', `No command ${id}`)
    return def
  }

  /** Reports a run. A listener that throws affects neither the run nor the other listeners. */
  function emitRecord(record: RunRecord) {
    for (const listener of listeners) {
      try {
        listener(record)
      } catch (error) {
        onListenerError(error)
      }
    }
  }

  /**
   * Checked before a run starts, and again first thing in its transaction: a run that waited
   * (for a confirmation, a blob check, a queued transaction) must not commit mid-rebase.
   */
  function assertUnlocked(id: string, target: Target) {
    if (syncLock.isLocked() && (target === 'synced' || lockedWhileSyncing.has(id))) {
      throw new CommandError('syncLocked', `${id} waits for the sync to finish`)
    }
  }

  const history: UndoHistory = {
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    async undo(long?: LongRun) {
      const entry = undoStack.at(-1)
      if (!entry) return null
      if (entry.target === 'none') throw new CommandError('failed', 'Nothing to undo')
      assertUnlocked('app.undo', entry.target)
      // Taken off before the transaction waits: a second undo meanwhile takes the next step, and
      // a command finishing meanwhile stacks on top without being popped in its place.
      const position = undoStack.length - 1
      undoStack.pop()
      const startedAt = now()
      const run = newRun(
        'user',
        entry.target,
        long ? { signal: long.signal, onProgress: (progress) => long.progress(progress) } : {},
      )
      let events: KeikoEvent[]
      try {
        ;({ events } = await transact(
          entry.target,
          async (tx, queue) => {
            assertUnlocked('app.undo', entry.target)
            run.tx = tx
            for (const step of entry.steps.toReversed()) {
              if (!step.def.undo) continue
              const ctx = contextFor(run, 'app.undo', [])
              await step.def.undo(step.params, step.result, ctx, { events: step.events })
            }
            enqueuePending(tx, queue, run, {
              commandId: 'app.undo',
              params: null,
              undoOf: entry.runId,
            })
          },
          { run },
        ))
      } catch (error) {
        undoStack.splice(Math.min(position, undoStack.length), 0, entry)
        throw error
      }
      if (events.length > 0) committed[entry.target] = run.hlc
      redoStack.push(entry)
      await keepHistory()
      emitRecord({
        ...recordOf(run, 'app.undo', undefined, startedAt, events),
        undoOf: entry.runId,
      })
      return entry.runId
    },
    async redo(long?: LongRun) {
      const entry = redoStack.pop()
      if (!entry) return null
      try {
        const { runId } = await runTop(
          entry.commandId,
          entry.params,
          {
            actor: 'user',
            confirmed: true,
            ...(long
              ? { signal: long.signal, onProgress: (progress) => long.progress(progress) }
              : {}),
          },
          { preview: false, fromRedo: true, ids: entry.ids },
        )
        return runId
      } catch (error) {
        redoStack.push(entry)
        throw error
      }
    },
  }

  function availability(actor: Actor): AvailabilityContext {
    return {
      store: options.store,
      local: options.localStore,
      now: now(),
      timeZone: timeZone(),
      settings: committedSettings,
      actor,
      history,
    }
  }

  function newRun(
    actor: Actor,
    target: Target,
    execute: ExecuteOptions,
    reuseIds?: Readonly<Record<string, string>>,
  ): Run {
    return {
      runId: options.eventIds.next(),

      order: 0,
      actor,
      hlc: options.clock.tick(),
      at: now(),
      timeZone: timeZone(),
      ids: createKeyedIds(options.ids, reuseIds),
      target,
      tx: null,
      steps: [],
      signal: execute.signal ?? NEVER_ABORTED,
      onProgress: execute.onProgress ?? (() => {}),
    }
  }

  function recordOf(
    run: Run,
    commandId: string,
    params: unknown,
    startedAt: number,
    events: readonly KeikoEvent[],
  ): RunRecord {
    return {
      runId: run.runId,
      commandId,
      actor: run.actor,
      params,
      target: run.target,
      status: 'ok',
      hlc: run.hlc,
      timeZone: run.timeZone,
      ids: { ...run.ids.issued },
      events,
      durationMs: now() - startedAt,
    }
  }

  /** The store a command sees. Events it emits are collected in `own` (for its undo). */
  function commandStore(
    run: Run,
    commandId: string,
    own: KeikoEvent[],
    proposalId?: string,
  ): CommandStore {
    const tx = run.tx
    if (!tx) {
      const refuse = (): never => {
        throw new CommandError('failed', `${commandId} doesn't write data`)
      }
      return {
        get: refuse,
        getMany: refuse,
        all: refuse,
        where: refuse,
        whereMany: refuse,
        range: refuse,
        emit: refuse,
      }
    }
    return {
      get: (table, id) => tx.get(table, id),
      getMany: (table, ids) => tx.getMany(table, ids),
      all: (table) => tx.all(table),
      where: (table, field, value) => tx.where(table, field, value),
      whereMany: (table, field, values) => tx.whereMany(table, field, values),
      range: (table, field, bounds) => tx.range(table, field, bounds),
      async emit(type, entityId, data) {
        const definition = eventCatalog[type]
        const event = {
          id: options.eventIds.next(),
          seq: null,
          epoch: epoch(),
          type,
          version: definition.version,
          entity: { kind: definition.entity, id: entityId },
          data,
          meta: {
            commandId,
            commandRunId: run.runId,
            actor: run.actor,
            deviceId: options.deviceId,
            hlc: run.hlc,
            index: run.order++,
            ...(proposalId ? { proposalId } : {}),
          },
        } as KeikoEvent
        await tx.append(event)
        own.push(tx.appended.at(-1)!)
      },
    }
  }

  function contextFor(
    run: Run,
    commandId: string,
    own: KeikoEvent[],
    proposalId?: string,
    ids: KeyedIds = run.ids,
  ): CommandContext {
    const synced = run.target === 'synced' && run.tx ? run.tx : options.store
    const local = run.target === 'local' && run.tx ? run.tx : options.localStore
    const settings = createSettingsReader(synced, local)
    return {
      store: commandStore(run, commandId, own, proposalId),
      synced,
      local,
      settings,
      clock: { now: () => run.at, hlc: run.hlc, timeZone: run.timeZone, order: () => run.order++ },
      ids,
      actor: run.actor,
      execute: (id, params, nested) => {
        // A nested run's ids live under a stable key of its own (a topic path, a proposal
        // item). Without one it gets no ids: counting calls would shift ids when a replay
        // takes another branch.
        const scope = nested?.idScope
        const nestedIds = scope === undefined ? noIds(id) : ids.scope(scope)
        return runNested(run, id, params, nested?.proposalId ?? proposalId, nestedIds)
      },
      progress: run.onProgress,
      signal: run.signal,
      history,
      commands: commandInfo,
      services: run.tx ? withoutNetwork(services, commandId) : services,
    }
  }

  async function invoke(
    run: Run,
    def: AnyCommand,
    params: unknown,
    proposalId?: string,
    ids: KeyedIds = run.ids,
    prepared?: JsonValue,
  ): Promise<unknown> {
    const own: KeikoEvent[] = []
    const result = await def.execute(
      params,
      contextFor(run, def.id, own, proposalId, ids),
      prepared,
    )
    if (def.flags.includes('U')) run.steps.push({ def, params, result, events: own })
    return result
  }

  async function runNested(
    run: Run,
    id: string,
    params: unknown,
    proposalId: string | undefined,
    ids: KeyedIds,
  ): Promise<unknown> {
    const def = lookup(id)
    const parsed = validateParams(def, params)
    // No `isEnabled` here: a nested command is part of a run that already passed its checks,
    // and the run must mean the same thing when it's replayed.
    if (targetOf(def) !== run.target) {
      throw new CommandError('failed', `${id} can't run inside a command that writes elsewhere`)
    }
    if (def.prepare) {
      throw new CommandError('failed', `${id} has a prepare step, so it can't run inside another`)
    }
    // A command the caller couldn't run directly stays out of reach through another one. (P is
    // fine: an assistant's nested calls only happen inside a proposal's preview.)
    if (isExternal(run.actor) && isHiddenFrom(def.flags)) {
      throw new CommandError('forbidden', `${id} is not available to ${run.actor}`)
    }
    return invoke(run, def, parsed, proposalId, ids)
  }

  /**
   * An AI/MCP call to a P command: dry-runs it for the preview, then stores it as a proposal item
   * instead of applying it. Same run (id, HLC, ids), same command id and actor as a direct call.
   */
  async function propose(
    def: AnyCommand,
    params: unknown,
    parsed: unknown,
    actor: 'ai' | 'mcp',
    execute: ExecuteOptions,
    call: CallOptions,
    startedAt: number,
    track: (run: Run) => void,
    replayed?: Run,
  ) {
    if (targetOf(def) !== 'synced' || def.prepare) {
      throw new CommandError('failed', `${def.id} can't be proposed`)
    }
    const current = replayed ?? newRun(actor, 'synced', execute)
    track(current)
    // The new item is previewed on top of the proposal's earlier included items, in order, so
    // it can build on them (a card in a deck the same proposal creates).
    const { result: preview } = await options.store.transaction(
      async (tx) => {
        current.tx = tx
        // Preview ids live under their own keys: they never decide the real ids, and a replay
        // gives the preview the same ids again.
        const scratch = current.ids.scope('preview')
        const earlier = call.proposalId ? await tx.get('proposals', call.proposalId) : undefined
        // Items refer to what earlier ones created; a create that found the thing already there
        // (a deck by name) returns another id, and later items follow it.
        const redirects = new Map<string, string>()
        for (const item of earlier?.items ?? []) {
          const itemDef = item.status === 'accepted' ? commandsById.get(item.commandId) : undefined
          if (!itemDef) continue
          try {
            const itemParams = redirectIds(item.params, redirects)
            const result = await invoke(
              current,
              itemDef,
              validateParams(itemDef, itemParams),
              undefined,
              scratch.scope(`item:${item.itemId}`),
            )
            for (const [from, to] of returnedIdRedirects(itemParams, result))
              redirects.set(from, to)
          } catch (error) {
            if (!(error instanceof CommandError)) throw error
            throw new CommandError(
              error.code,
              `An earlier change in this proposal no longer applies (${item.commandId}: ${error.message})`,
              error.issues,
            )
          }
        }
        const before = tx.appended.length
        const redirected = redirects.size
          ? validateParams(def, redirectIds(params, redirects))
          : parsed
        // What an AI or MCP writes is checked before the user sees it (a card's quality): a
        // problem the change brings refuses the call, so the caller can fix it; one that was
        // there before (an edit to a note that already broke a rule) doesn't. A replay keeps
        // what was proposed.
        const check = replayed ? undefined : def.checkProposal
        const prior = check ? await check(redirected, undefined, tx) : []
        const result = await invoke(current, def, redirected, undefined, scratch.scope('new'))
        const after = check ? await check(redirected, result, tx) : []
        const brought = after.find((problem) => !prior.some((p) => p.code === problem.code))
        if (brought) throw new CommandError('failed', brought.message)
        return tx.appended.slice(before)
      },
      { dryRun: true },
    )
    current.steps = []
    const { result, events } = await options.store.transaction(async (tx) => {
      if (!replayed) assertUnlocked(def.id, 'synced')
      current.tx = tx
      const written = await writeProposal(
        commandStore(current, def.id, []),
        current.ids,
        current.at,
        {
          proposalId: call.proposalId,
          requestId: call.requestId,
          source: { actor, chatId: call.chatId ?? null },
          commandId: def.id,
          params: params as JsonValue,
          preview: preview.map(({ type, entity, data }) => ({
            type,
            entity,
            data: data as JsonValue,
          })),
        },
      )
      enqueuePending(tx, (entry) => tx.enqueue(entry), current, {
        commandId: def.id,
        params,
        proposal: call,
      })
      return written
    })
    if (!replayed)
      emitRecord({ ...recordOf(current, def.id, params, startedAt, events), proposal: call })
    return { result, events, runId: current.runId }
  }

  /**
   * Re-runs a recorded command for a sync rebase, on whatever state the store now holds: same
   * run id, actor, HLC, time zone and ids. Undo runs re-append the compensating events they
   * produced (their intent is "revert those changes"). Not recorded in history or `onRun`.
   */
  async function replayRun(record: ReplayRecord): Promise<ReplayOutcome> {
    try {
      const def = commandsById.get(record.commandId)
      if (record.undoOf !== undefined) {
        const { events } = await options.store.transaction(async (tx) => {
          for (const event of record.events)
            await tx.append({ ...event, seq: null, epoch: epoch() })
        })
        return { ok: true, events }
      }
      if (!def) throw new CommandError('unknownCommand', `No command ${record.commandId}`)
      const parsed = validateParams(def, record.params)
      const run: Run = {
        runId: record.runId,

        order: 0,
        actor: record.actor,
        hlc: record.hlc,
        at: record.at,
        timeZone: record.timeZone,
        ids: createKeyedIds(options.ids, record.ids),
        target: targetOf(def),
        tx: null,
        steps: [],
        signal: NEVER_ABORTED,
        onProgress: () => {},
        ...(record.prepared !== undefined ? { prepared: record.prepared } : {}),
      }
      if (record.proposal && isExternal(record.actor)) {
        const { events } = await propose(
          def,
          record.params,
          parsed,
          record.actor,
          {},
          record.proposal,
          0,
          () => {},
          run,
        )
        return { ok: true, events }
      }
      if (run.target !== 'synced') throw new CommandError('failed', `${def.id} isn't synced`)
      const { events } = await options.store.transaction(async (tx) => {
        run.tx = tx
        await invoke(run, def, parsed, undefined, run.ids, run.prepared)
      })
      return { ok: true, events }
    } catch (error) {
      if (error instanceof CommandError) return { ok: false, error: error.toJSON() }
      // A command bug (an id key used twice) becomes a conflict the user can drop, instead of
      // breaking every sync while the command stays pending.
      // Checked by name, like SyncError: robust if two copies of core are ever loaded.
      if (error instanceof Error && error.name === 'IdKeyError') {
        return { ok: false, error: { code: 'failed', message: error.message, issues: [] } }
      }
      throw error
    }
  }

  interface RunMode {
    preview: boolean
    fromRedo?: boolean
    propose?: CallOptions
    ids?: Readonly<Record<string, string>>
  }

  function reportActivity(activity: Activity) {
    for (const listener of activityListeners) {
      try {
        listener(activity)
      } catch (error) {
        onListenerError(error)
      }
    }
  }

  /**
   * A top-level run, reported to activity listeners while it runs. A redo is reported as the
   * `app.redo` that runs it, and a preview not at all.
   */
  async function runTop(id: string, params: unknown, execute: ExecuteOptions, mode: RunMode) {
    if (mode.preview || mode.fromRedo) return runCommand(id, params, execute, mode)
    const key = ++activityKeys
    const actor = execute.actor ?? 'user'
    const report = (progress: Progress | null, done: boolean) =>
      reportActivity({ key, commandId: id, actor, progress, done })
    report(null, false)
    try {
      return await runCommand(
        id,
        params,
        {
          ...execute,
          onProgress: (progress) => {
            execute.onProgress?.(progress)
            report(progress, false)
          },
        },
        mode,
      )
    } finally {
      report(null, true)
    }
  }

  async function runCommand(
    id: string,
    params: unknown,
    execute: ExecuteOptions,
    mode: RunMode,
  ): Promise<{ result: unknown; events: KeikoEvent[]; runId: string; proposed?: boolean }> {
    const actor = execute.actor ?? 'user'
    const startedAt = now()
    let run: Run | null = null
    let done: { value: { result: unknown; events: KeikoEvent[]; runId: string }; record: RunRecord }
    try {
      const def = lookup(id)
      const parsed = validateParams(def, params)
      if (def.isEnabled && !(await def.isEnabled(availability(actor)))) {
        throw new CommandError('unavailable', `${id} is not available right now`)
      }
      const proposing = isExternal(actor) && def.flags.includes('P')
      if (isExternal(actor)) {
        if (isHiddenFrom(def.flags)) {
          throw new CommandError('forbidden', `${id} is not available to ${actor}`)
        }
        if (proposing && !mode.propose) {
          throw new CommandError(
            'proposalRequired',
            `${id} from ${actor} must be proposed to the user (use bus.call)`,
          )
        }
      }
      const target = targetOf(def)
      assertUnlocked(id, target)
      // After the actor and lock checks: a call that may not run learns nothing about blobs.
      const blobs =
        (await def.blobs?.(parsed, { store: options.store, commands: commandInfo })) ?? []
      for (const blobId of blobs) {
        if (services.blobs && !(await services.blobs.has(blobId))) {
          throw new CommandError('failed', `Blob ${blobId} hasn't been uploaded`)
        }
      }
      if (proposing && mode.propose && isExternal(actor)) {
        const proposed = await propose(
          def,
          params,
          parsed,
          actor,
          execute,
          mode.propose,
          startedAt,
          (r) => {
            run = r
          },
        )
        // A proposal is written to the synced store: the kept history follows it.
        const [first] = proposed.events
        if (first) {
          committed.synced = first.meta.hlc
          await keepHistory()
        }
        return { ...proposed, proposed: true }
      }
      if (!mode.preview && def.flags.includes('D')) {
        const confirmed =
          (execute.confirmed === true && !isExternal(actor)) ||
          (await options.confirm?.({ commandId: id, params: parsed, actor })) === true
        if (!confirmed)
          throw new CommandError('confirmationRequired', `${id} needs your confirmation`)
      }

      if (mode.preview && (target === 'none' || def.prepare)) {
        // Nothing to roll back: previewing it would really run it (an undo, a sync discard, the
        // network calls of a prepare step).
        throw new CommandError('unavailable', `${id} can't be previewed`)
      }
      const current = newRun(actor, target, execute, mode.ids)
      run = current
      if (def.prepare) {
        const context: PrepareContext = {
          store: options.store,
          local: options.localStore,
          settings: committedSettings,
          services,
          actor,
          progress: current.onProgress,
          signal: current.signal,
        }
        const prepared = await def.prepare(parsed, context)
        if (prepared !== undefined) current.prepared = JSON.parse(JSON.stringify(prepared))
      }
      let outcome: { result: unknown; events: KeikoEvent[] }
      if (target === 'none') {
        outcome = {
          result: await invoke(current, def, parsed, undefined, current.ids, current.prepared),
          events: [],
        }
      } else {
        outcome = await transact(
          target,
          async (tx, queue) => {
            assertUnlocked(id, target)
            current.tx = tx
            const result = await invoke(
              current,
              def,
              parsed,
              undefined,
              current.ids,
              current.prepared,
            )
            // The params as the caller sent them: parsing again must see the original input
            // (a schema's cleaned-up output isn't always valid input).
            enqueuePending(tx, queue, current, { commandId: id, params })
            return result
          },
          { dryRun: mode.preview, run: current },
        )
      }

      // A run that changed nothing (an idempotent repeat) leaves no undo step.
      if (!mode.preview && outcome.events.length > 0 && target !== 'none') {
        committed[target] = current.hlc
        if (def.flags.includes('U') && current.steps.length > 0) {
          undoStack.push({
            runId: current.runId,
            commandId: id,
            // As sent, for redo (see the outbox entry above).
            params,
            target,
            steps: current.steps,
            ids: { ...current.ids.issued },
          })
          if (undoStack.length > undoLimit) undoStack.shift()
          if (!mode.fromRedo) redoStack.length = 0
        }
        // Every change moves the HLC the kept history must match, undoable or not.
        await keepHistory()
      }
      done = {
        value: { ...outcome, runId: current.runId },
        record: recordOf(current, id, parsed, startedAt, outcome.events),
      }
    } catch (error) {
      if (!mode.preview) {
        const failure =
          error instanceof CommandError ? error : new CommandError('failed', String(error))
        emitRecord({
          runId: run?.runId ?? options.eventIds.next(),
          commandId: id,
          actor,
          params,
          target: run?.target ?? 'none',
          status: run ? 'failed' : 'rejected',
          error: { code: failure.code, message: failure.message },
          ...(run ? { hlc: run.hlc, timeZone: run.timeZone } : {}),
          ids: run ? { ...run.ids.issued } : {},
          events: [],
          durationMs: now() - startedAt,
        })
      }
      throw error
    }
    // Reported once the run is settled, outside its error handling.
    if (!mode.preview) emitRecord(done.record)
    return done.value
  }

  return {
    async execute(id, ...[params, execute]) {
      const { result } = await runTop(id, params, execute ?? {}, { preview: false })
      return result as never
    },
    async preview(id, ...[params, execute]) {
      const { result, events } = await runTop(id, params, execute ?? {}, { preview: true })
      return { result: result as never, events }
    },
    async query(id, ...[params, queryOptions]) {
      const def = queriesById.get(id)
      if (!def) throw new CommandError('unknownCommand', `No query ${id}`)
      const actor = queryOptions?.actor ?? 'user'
      if (isExternal(actor) && def.flags.includes('H')) {
        throw new CommandError('forbidden', `${id} is not available to ${actor}`)
      }
      const reads = queryOptions?.reads
      const ctx: QueryContext = {
        services,
        store: reads?.store ?? options.store,
        local: reads?.local ?? options.localStore,
        settings: reads ? createSettingsReader(reads.store, reads.local) : committedSettings,
        actor,
        commands: commandList,
        now: now(),
        timeZone: timeZone(),
      }
      return def.run(validateParams(def, params), ctx) as never
    },
    async call(actor, id, params, callOptions = {}) {
      const { result, proposed } = await runTop(
        id,
        params,
        { actor },
        { preview: false, propose: callOptions },
      )
      if (!proposed) return { status: 'done', result }
      const { proposalId, itemId } = result as { proposalId: string; itemId: string }
      return { status: 'proposed', proposalId, itemId }
    },
    replay: replayRun,
    clearHistory() {
      undoStack.length = 0
      redoStack.length = 0
      return keepHistory()
    },
    onRun(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    onActivity(listener) {
      activityListeners.add(listener)
      return () => activityListeners.delete(listener)
    },
  }
}
