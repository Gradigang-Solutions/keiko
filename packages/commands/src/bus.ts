import {
  createRecordingIds,
  createReplayIds,
  eventCatalog,
  parseHlc,
  type Actor,
  type HlcClock,
  type IdGenerator,
  type JsonValue,
  type KeikoEvent,
  type Store,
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
}

export interface ConfirmationRequest {
  commandId: string
  params: unknown
  actor: Actor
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
  /** Ids the run took from `ctx.ids`, in order, so a replay can reuse them. */
  ids: readonly string[]
  events: readonly KeikoEvent[]
  durationMs: number
  /** For an undo: the run it reverted. */
  undoOf?: string
  /** For an AI/MCP call that became a proposal: the call's options, so a replay does the same. */
  proposal?: CallOptions
}

export interface BusOptions {
  /** Synced data. */
  store: Store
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
  timeZone: string
  ids: readonly string[]
  events: readonly KeikoEvent[]
  undoOf?: string
  proposal?: CallOptions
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
  /** Sync rebase: re-runs a pending command on the store's current state (see `ReplayRecord`). */
  replay(record: ReplayRecord): Promise<ReplayOutcome>
  /** Forgets undo/redo history (after a rebase rewrote what it refers to). */
  clearHistory(): void
}

interface Step {
  def: AnyCommand
  params: unknown
  result: unknown
  events: KeikoEvent[]
}

interface HistoryEntry {
  runId: string
  commandId: string
  params: unknown
  target: Target
  /** Undoable runs of the group (the command and the commands it called), in completion order. */
  steps: Step[]
}

interface Run {
  runId: string
  actor: Actor
  hlc: string
  timeZone: string
  ids: ReturnType<typeof createRecordingIds>
  target: Target
  tx: Transaction | null
  steps: Step[]
  signal: Signal
  onProgress: (progress: Progress) => void
}

const NEVER_ABORTED: Signal = { aborted: false }

function targetOf(def: AnyCommand): Target {
  if (def.writes === 'none') return 'none'
  return def.flags.includes('S') ? 'synced' : 'local'
}

function parse(def: AnyCommand | AnyQuery, params: unknown): unknown {
  if (!def.schema) {
    if (params !== undefined) throw new CommandError('invalidParams', `${def.id} takes no params`)
    return undefined
  }
  const parsed = def.schema.safeParse(params)
  if (!parsed.success) {
    throw new CommandError(
      'invalidParams',
      `Invalid params for ${def.id}`,
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(params)'}: ${issue.message}`),
    )
  }
  return parsed.data
}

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
  const undoStack: HistoryEntry[] = []
  const redoStack: HistoryEntry[] = []

  const committedSettings = createSettingsReader(options.store, options.localStore)

  function storeFor(target: 'synced' | 'local'): Store {
    return target === 'synced' ? options.store : options.localStore
  }

  function lookup(id: string): AnyCommand {
    const def = commandsById.get(id)
    if (!def) throw new CommandError('notFound', `No command ${id}`)
    return def
  }

  function emitRecord(record: RunRecord) {
    for (const listener of listeners) listener(record)
  }

  function assertUnlocked(id: string, target: Target) {
    if (syncLock.isLocked() && (target === 'synced' || lockedWhileSyncing.has(id))) {
      throw new CommandError('syncLocked', `${id} waits for the sync to finish`)
    }
  }

  const history: UndoHistory = {
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    async undo() {
      const entry = undoStack.at(-1)
      if (!entry) return null
      if (entry.target === 'none') throw new CommandError('failed', 'Nothing to undo')
      assertUnlocked('app.undo', entry.target)
      const startedAt = now()
      const run = newRun('user', entry.target, {})
      const { events } = await storeFor(entry.target).transaction(async (tx) => {
        run.tx = tx
        for (const step of entry.steps.toReversed()) {
          if (!step.def.undo) continue
          const ctx = contextFor(run, 'app.undo', [])
          await step.def.undo(step.params, step.result, ctx, { events: step.events })
        }
      })
      undoStack.pop()
      redoStack.push(entry)
      emitRecord({
        ...recordOf(run, 'app.undo', undefined, startedAt, events),
        undoOf: entry.runId,
      })
      return entry.runId
    },
    async redo() {
      const entry = redoStack.pop()
      if (!entry) return null
      try {
        const { runId } = await runTop(
          entry.commandId,
          entry.params,
          { actor: 'user', confirmed: true },
          { preview: false, fromRedo: true },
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
      settings: committedSettings,
      actor,
      history,
    }
  }

  function newRun(actor: Actor, target: Target, execute: ExecuteOptions): Run {
    return {
      runId: options.eventIds.next(),
      actor,
      hlc: options.clock.tick(),
      timeZone: timeZone(),
      ids: createRecordingIds(options.ids),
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
      ids: [...run.ids.issued],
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
      return { get: refuse, all: refuse, emit: refuse }
    }
    return {
      get: (table, id) => tx.get(table, id),
      all: (table) => tx.all(table),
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
  ): CommandContext {
    const synced = run.target === 'synced' && run.tx ? run.tx : options.store
    const local = run.target === 'local' && run.tx ? run.tx : options.localStore
    const settings = createSettingsReader(synced, local)
    const ms = parseHlc(run.hlc).ms
    return {
      store: commandStore(run, commandId, own, proposalId),
      synced,
      local,
      settings,
      clock: { now: () => ms, hlc: run.hlc, timeZone: run.timeZone },
      ids: run.ids,
      actor: run.actor,
      execute: (id, params, nested) => runNested(run, id, params, nested?.proposalId ?? proposalId),
      progress: run.onProgress,
      signal: run.signal,
      history,
      commands: commandInfo,
      services,
    }
  }

  async function invoke(
    run: Run,
    def: AnyCommand,
    params: unknown,
    proposalId?: string,
  ): Promise<unknown> {
    const own: KeikoEvent[] = []
    const result = await def.execute(params, contextFor(run, def.id, own, proposalId))
    if (def.flags.includes('U')) run.steps.push({ def, params, result, events: own })
    return result
  }

  async function runNested(
    run: Run,
    id: string,
    params: unknown,
    proposalId?: string,
  ): Promise<unknown> {
    const def = lookup(id)
    const parsed = parse(def, params)
    if (def.isEnabled && !(await def.isEnabled(availability(run.actor)))) {
      throw new CommandError('unavailable', `${id} is not available right now`)
    }
    if (targetOf(def) !== run.target) {
      throw new CommandError('failed', `${id} can't run inside a command that writes elsewhere`)
    }
    return invoke(run, def, parsed, proposalId)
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
    if (targetOf(def) !== 'synced') throw new CommandError('failed', `${def.id} can't be proposed`)
    const current = replayed ?? newRun(actor, 'synced', execute)
    track(current)
    const { events: preview } = await options.store.transaction(
      async (tx) => {
        current.tx = tx
        await invoke(current, def, parsed)
      },
      { dryRun: true },
    )
    current.steps = []
    const { result, events } = await options.store.transaction(async (tx) => {
      current.tx = tx
      return writeProposal(
        commandStore(current, def.id, []),
        current.ids,
        parseHlc(current.hlc).ms,
        {
          proposalId: call.proposalId,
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
    })
    if (!replayed)
      emitRecord({ ...recordOf(current, def.id, params, startedAt, events), proposal: call })
    return { result, events, runId: current.runId }
  }

  /**
   * Re-runs a recorded command for a sync rebase, on whatever state the store now holds: same
   * run id, actor, HLC, time zone and ids. Fact commands (`replay: 'events'`) and undo runs
   * re-append their original events. Not recorded in history or reported to `onRun`.
   */
  async function replayRun(record: ReplayRecord): Promise<ReplayOutcome> {
    try {
      const def = commandsById.get(record.commandId)
      if (record.undoOf !== undefined || def?.replay === 'events') {
        const { events } = await options.store.transaction(async (tx) => {
          for (const event of record.events)
            await tx.append({ ...event, seq: null, epoch: epoch() })
        })
        return { ok: true, events }
      }
      if (!def) throw new CommandError('notFound', `No command ${record.commandId}`)
      const parsed = parse(def, record.params)
      const run: Run = {
        runId: record.runId,
        actor: record.actor,
        hlc: record.hlc,
        timeZone: record.timeZone,
        ids: createRecordingIds(createReplayIds(record.ids, options.ids)),
        target: targetOf(def),
        tx: null,
        steps: [],
        signal: NEVER_ABORTED,
        onProgress: () => {},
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
        await invoke(run, def, parsed)
      })
      return { ok: true, events }
    } catch (error) {
      if (error instanceof CommandError) return { ok: false, error: error.toJSON() }
      throw error
    }
  }

  async function runTop(
    id: string,
    params: unknown,
    execute: ExecuteOptions,
    mode: { preview: boolean; fromRedo?: boolean; propose?: CallOptions },
  ): Promise<{ result: unknown; events: KeikoEvent[]; runId: string; proposed?: boolean }> {
    const actor = execute.actor ?? 'user'
    const startedAt = now()
    let run: Run | null = null
    try {
      const def = lookup(id)
      const parsed = parse(def, params)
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
        return { ...proposed, proposed: true }
      }
      if (!mode.preview && def.flags.includes('D')) {
        const confirmed =
          (execute.confirmed === true && !isExternal(actor)) ||
          (await options.confirm?.({ commandId: id, params: parsed, actor })) === true
        if (!confirmed)
          throw new CommandError('confirmationRequired', `${id} needs your confirmation`)
      }

      const current = newRun(actor, target, execute)
      run = current
      let outcome: { result: unknown; events: KeikoEvent[] }
      if (target === 'none') {
        outcome = { result: await invoke(current, def, parsed), events: [] }
      } else {
        outcome = await storeFor(target).transaction(
          async (tx) => {
            current.tx = tx
            return invoke(current, def, parsed)
          },
          { dryRun: mode.preview },
        )
      }

      if (!mode.preview) {
        if (def.flags.includes('U') && current.steps.length > 0) {
          undoStack.push({
            runId: current.runId,
            commandId: id,
            params: parsed,
            target,
            steps: current.steps,
          })
          if (undoStack.length > undoLimit) undoStack.shift()
          if (!mode.fromRedo) redoStack.length = 0
        }
        emitRecord(recordOf(current, id, parsed, startedAt, outcome.events))
      }
      return { ...outcome, runId: current.runId }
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
          ids: run ? [...run.ids.issued] : [],
          events: [],
          durationMs: now() - startedAt,
        })
      }
      throw error
    }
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
      if (!def) throw new CommandError('notFound', `No query ${id}`)
      const actor = queryOptions?.actor ?? 'user'
      if (isExternal(actor) && def.flags.includes('H')) {
        throw new CommandError('forbidden', `${id} is not available to ${actor}`)
      }
      const ctx: QueryContext = {
        services,
        store: options.store,
        local: options.localStore,
        settings: committedSettings,
        actor,
        commands: commandList,
        now: now(),
        timeZone: timeZone(),
      }
      return def.run(parse(def, params), ctx) as never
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
    },
    onRun(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
