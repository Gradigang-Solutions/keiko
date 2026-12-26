import {
  reportError,
  type Actor,
  type HlcClock,
  type IdGenerator,
  type JsonValue,
  type ProposalRow,
  type ReadTables,
  type Row,
  type RowChange,
  type Store,
  type TableName,
  type Transaction,
} from '@keiko/core'
import { isExternal } from './actors.ts'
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
  RunEffect,
  Signal,
} from './define.ts'
import { createUndoHistory, writeBack, type KeptHistory } from './history.ts'
import type { Services } from './services.ts'
import { CommandError } from './errors.ts'
import {
  commands as registeredCommands,
  queries as registeredQueries,
  type CommandId,
  type CommandMap,
  type PagedQueryId,
  type QueryId,
  type QueryMap,
} from './registry.ts'
import { batchOfRequest, batchRequest, draftBatch, itemRequest } from './proposal/batch.ts'
import { heldBy, itemOfRequest, requireOpen, writeProposal } from './proposal/commands.ts'
import {
  draftCall,
  draftedAgain,
  draftProposal,
  readInProposal,
  previewOf,
  type DryRun,
  type ItemOfRequest,
} from './proposal/dryRun.ts'
import { createRenderer, type Renderer } from './content/renderer.ts'
import { createPace, UNPACED } from './pace.ts'
import { createSettingsReader } from './settings/read.ts'
import type { NoteFile } from './content/files.ts'
import { refuseInternal, takesFiles, validateParams } from './validate.ts'

export interface ExecuteOptions {
  actor?: Actor
  confirmed?: boolean
  /** An undo with a scope takes back only its steps: Review's never reaches another screen's. */
  undoScope?: string
  signal?: Signal
  onProgress?: (progress: Progress) => void
}

export interface QueryOptions {
  actor?: Actor
  reads?: ReadTables
  /** The server reads one library for devices in several zones. */
  timeZone?: string
  paced?: boolean
}

export interface ConfirmationRequest {
  commandId: string
  params: unknown
  actor: Actor
}

/** `done` is reported once, however the run ends. */
export interface Activity {
  key: number
  commandId: string
  actor: Actor
  progress: Progress | null
  done: boolean
}

export interface RunRecord {
  runId: string
  commandId: string
  actor: Actor
  params: unknown
  status: 'ok' | 'rejected' | 'failed'
  error?: { code: string; message: string }
  /** Absent when the run was rejected before running. */
  hlc?: string
  timeZone?: string
  /** Derived tables aside; an undo's and a redo's included. */
  tables: TableName[]
  effects: RunEffect[]
  durationMs: number
  proposal?: CallOptions
}

export interface BusOptions {
  store: Store
  deviceId: string
  clock: HlcClock
  ids: IdGenerator
  runIds: IdGenerator
  /** Commands see it only through `ctx.clock`. */
  now?: () => number
  timeZone?: () => string
  /** Without it, `confirm` commands need `confirmed`. */
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  services?: Services
  commands?: readonly AnyCommand[]
  queries?: readonly AnyQuery[]
  undoLimit?: number
  /** Keeps the undo history in the library's meta (never synced), so it outlives a reload. */
  undoHistory?: KeptHistory
  /** By default logged: the run stands and its caller never sees the error. */
  onListenerError?: (error: unknown) => void
}

type ExecuteArgs<P> = undefined extends P
  ? [params?: P, options?: ExecuteOptions]
  : [params: P, options?: ExecuteOptions]
type QueryArgs<P> = undefined extends P
  ? [params?: P, options?: QueryOptions]
  : [params: P, options?: QueryOptions]
export type AsksPage = { limit: number } | { cursor: string }

type CallOutcome =
  | { status: 'done'; result: unknown }
  | {
      status: 'proposed'
      proposalId: string
      itemId: string
      items?: number
      lastItemId?: string
      closed?: 'applied' | 'discarded' | 'withdrawn'
      summary?: string
      /** The ids a create makes, for later changes in the proposal to name. */
      result?: unknown
    }
  | {
      status: 'checked'
      summary?: string
      result?: unknown
      changes: Record<string, number>
    }

interface CallOptions {
  proposalId?: string
  /** When `proposalId` has closed, start a new proposal instead of refusing. */
  startIfClosed?: boolean
  chatId?: string
  task?: string
  client?: string
  /** A retry with the same id doesn't propose the change twice. */
  requestId?: string
  /** `unlessProposed`: the batch this request already proposed, else a dry run. */
  dryRun?: boolean | 'unlessProposed'
  /** For a batch: what its notes may name. Never from the client itself. */
  files?: readonly NoteFile[]
  /** What the client sent beside the params, for telling a retry from another batch. */
  sent?: JsonValue
}

export interface Bus {
  execute<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<CommandMap[K]['result']>
  preview<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<{ result: CommandMap[K]['result']; changes: RowChange[] }>
  query<K extends PagedQueryId>(
    id: K,
    params: NonNullable<QueryMap[K]['params']> & AsksPage,
    options?: QueryOptions,
  ): Promise<QueryMap[K]['page']>
  query<K extends QueryId>(
    id: K,
    ...args: QueryArgs<QueryMap[K]['params']>
  ): Promise<QueryMap[K]['result']>
  /** Commands that change the user's data are validated and previewed, then proposed, not run. */
  call(
    actor: 'ai' | 'mcp',
    id: string,
    params: unknown,
    options?: CallOptions,
  ): Promise<CallOutcome>
  onRun(listener: (record: RunRecord) => void): () => void
  onActivity(listener: (activity: Activity) => void): () => void
  clearHistory(): Promise<void>
}

interface Run {
  runId: string
  order: number
  actor: Actor
  hlc: string
  /** Not HLC time: that follows the fastest clock among devices, dating work in the future. */
  at: number
  timeZone: string
  tx: Transaction | null
  signal: Signal
  onProgress: (progress: Progress) => void
  clearsHistory?: boolean
  prepared?: JsonValue
  effects: Set<RunEffect>
  renderer: Renderer
}

function effectsOf(def: AnyCommand, params: unknown): readonly RunEffect[] {
  const { effects } = def
  return typeof effects === 'function' ? effects(params) : (effects ?? [])
}

const NEVER_ABORTED: Signal = { aborted: false }

/** A message to itself where it can: a nested timeout waits at least 4 ms in browsers. */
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

const networkServices = ['ai', 'account', 'auth', 'sync'] as const

/** A transaction holds the whole library, so network services throw in it: they go in `prepare`. */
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

const tablesOf = (changes: readonly RowChange[]) => [
  ...new Set(changes.map((change) => change.table)),
]

export function createBus(options: BusOptions): Bus {
  const commandList = options.commands ?? registeredCommands
  const queryList = options.queries ?? registeredQueries
  const commandsById = new Map(commandList.map((c) => [c.id, c]))
  const queriesById = new Map(queryList.map((q) => [q.id, q]))
  const commandInfo: ReadonlyMap<string, CommandInfo> = commandsById
  const now = options.now ?? (() => Date.now())
  const timeZone = options.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const services = options.services ?? {}
  const listeners = new Set<(record: RunRecord) => void>()
  const activityListeners = new Set<(activity: Activity) => void>()
  let activityKeys = 0
  const onListenerError = options.onListenerError ?? reportError
  const committedSettings = createSettingsReader(options.store)

  /**
   * A run cancelled by the time its command returns rolls back too, so a cancel the work didn't see
   * in time still keeps nothing.
   */
  async function transact<R>(
    run: Run,
    fn: (tx: Transaction) => Promise<R>,
    { dryRun = false }: { dryRun?: boolean } = {},
  ) {
    try {
      return await options.store.transaction(
        async (tx) => {
          run.tx = tx
          const result = await fn(tx)
          if (run.signal.aborted) throw new CommandError('cancelled', 'Cancelled')
          return result
        },
        {
          hlc: run.hlc,
          dryRun,
          run: {
            async progress(progress) {
              run.onProgress(progress)
              await nextTask()
            },
            signal: run.signal,
          },
        },
      )
    } catch (error) {
      // By name: robust if two copies of core are ever loaded.
      if (error instanceof Error && error.name === 'CancelledError') {
        throw new CommandError('cancelled', 'Cancelled')
      }
      throw error
    } finally {
      run.tx = null
    }
  }

  function lookup(id: string): AnyCommand {
    const def = commandsById.get(id)
    if (!def) throw new CommandError('unknownCommand', `No command ${id}`)
    return def
  }

  function emitRecord(record: RunRecord) {
    for (const listener of listeners) {
      try {
        listener(record)
      } catch (error) {
        onListenerError(error)
      }
    }
  }

  /** A run of its own with a new HLC, so it syncs and wins like any change. */
  async function restore(changes: readonly RowChange[], side: 'before' | 'after', long?: LongRun) {
    const run = newRun(
      'user',
      long ? { signal: long.signal, onProgress: (progress) => long.progress(progress) } : {},
    )
    const startedAt = now()
    const { result: restored, changes: written } = await transact(run, (tx) =>
      writeBack(tx, changes, side),
    )
    if (!restored) return false
    emitRecord({
      runId: run.runId,
      commandId: side === 'before' ? 'app.undo' : 'app.redo',
      actor: 'user',
      params: null,
      status: 'ok',
      // The command's own run (`app.undo`) carries its effect.
      effects: [],
      hlc: run.hlc,
      timeZone: run.timeZone,
      tables: tablesOf(written),
      durationMs: now() - startedAt,
    })
    return true
  }

  const undo = createUndoHistory({
    store: options.store,
    ...(options.undoHistory ? { kept: options.undoHistory } : {}),
    limit: options.undoLimit ?? 100,
    now,
    onError: onListenerError,
    restore,
  })
  const { history } = undo

  function availability(actor: Actor): AvailabilityContext {
    return {
      store: options.store,
      now: now(),
      timeZone: timeZone(),
      settings: committedSettings,
      actor,
      history,
    }
  }

  function newRun(actor: Actor, execute: ExecuteOptions): Run {
    return {
      runId: options.runIds.next(),
      order: 0,
      actor,
      hlc: options.clock.tick(),
      at: now(),
      timeZone: timeZone(),
      tx: null,
      effects: new Set(),
      renderer: createRenderer(UNPACED),
      signal: execute.signal ?? NEVER_ABORTED,
      onProgress: execute.onProgress ?? (() => {}),
    }
  }

  function commandStore(run: Run, commandId: string): CommandStore {
    if (run.tx) return run.tx
    const refuse = (): never => {
      throw new CommandError('failed', `${commandId} doesn't write data`)
    }
    return {
      get: (table, id) => options.store.get(table, id),
      getMany: (table, ids) => options.store.getMany(table, ids),
      all: (table) => options.store.all(table),
      where: (table, field, value) => options.store.where(table, field, value),
      whereMany: (table, field, values) => options.store.whereMany(table, field, values),
      range: (table, index, bounds) => options.store.range(table, index, bounds),
      put: refuse,
      putMany: refuse,
      patch: refuse,
      delete: refuse,
      removeAll: refuse,
    }
  }

  function contextFor(run: Run, commandId: string, proposalId?: string): CommandContext {
    const store = commandStore(run, commandId)
    return {
      store,
      settings: run.tx ? createSettingsReader(run.tx) : committedSettings,
      clock: { now: () => run.at, hlc: run.hlc, timeZone: run.timeZone, order: () => run.order++ },
      ids: options.ids,
      actor: run.actor,
      drafting: proposalId !== undefined || isExternal(run.actor),
      execute: (id, params, nested) => runNested(run, id, params, nested?.proposalId ?? proposalId),
      progress: run.onProgress,
      signal: run.signal,
      history: {
        ...history,
        clear: () => {
          run.clearsHistory = true
        },
      },
      commands: commandInfo,
      services: run.tx ? withoutNetwork(services, commandId) : services,
      renderer: run.renderer,
    }
  }

  async function invoke(
    run: Run,
    def: AnyCommand,
    params: unknown,
    proposalId?: string,
  ): Promise<unknown> {
    return def.execute(params, contextFor(run, def.id, proposalId), run.prepared)
  }

  async function runNested(
    run: Run,
    id: string,
    params: unknown,
    proposalId: string | undefined,
  ): Promise<unknown> {
    const def = lookup(id)
    const parsed = validateParams(def, params)
    // No `isEnabled` here: a nested command is part of a run that already passed its checks.
    if (def.writes && !run.tx) {
      throw new CommandError(
        'failed',
        `${id} writes, so it can't run inside a command that doesn't`,
      )
    }
    if (def.prepare) {
      throw new CommandError('failed', `${id} has a prepare step, so it can't run inside another`)
    }
    // A command the caller couldn't run directly stays out of reach through another one (an
    // assistant's nested calls only happen inside a proposal's preview).
    if (isExternal(run.actor) && def.ai === 'never') {
      throw new CommandError('forbidden', `${id} is not available to ${run.actor}`)
    }
    const result = await invoke(run, def, parsed, proposalId)
    for (const effect of effectsOf(def, parsed)) run.effects.add(effect)
    return result
  }

  function dryRunOf(run: Run): DryRun {
    run.renderer = createRenderer(createPace(nextTask))
    return {
      transact: (fn) => transact(run, fn, { dryRun: true }),
      invoke: (def, params) => invoke(run, def, params),
      context: (def) => contextFor(run, def.id),
      renderer: run.renderer,
      commands: commandsById,
    }
  }

  async function propose(
    def: AnyCommand,
    params: unknown,
    parsed: unknown,
    actor: 'ai' | 'mcp',
    execute: ExecuteOptions,
    call: CallOptions,
    startedAt: number,
  ) {
    if (!def.writes || def.prepare) {
      throw new CommandError('failed', `${def.id} can't be proposed`)
    }
    const current = newRun(actor, execute)
    const { runId } = current
    const unwritten = (result: object) => ({ result, changes: [] as RowChange[], runId })
    const counted = (changes: readonly { table: string }[]) => {
      const counts: Record<string, number> = {}
      for (const { table } of changes) counts[table] = (counts[table] ?? 0) + 1
      return counts
    }
    const requestId = call.dryRun === true ? undefined : call.requestId
    const written = (tx: Transaction, items: Parameters<typeof writeProposal>[3]['items']) =>
      writeProposal(tx, options.ids, current.at, {
        proposalId: call.proposalId,
        ...(call.startIfClosed ? { startIfClosed: true } : {}),
        source: {
          actor,
          chatId: call.chatId ?? null,
          ...(call.client ? { client: call.client } : {}),
          ...(call.task ? { task: call.task } : {}),
        },
        items,
      })
    const recorded = (stored: unknown, changes: RowChange[]) =>
      emitRecord({ ...recordOf(current, def.id, stored, startedAt, changes, []), proposal: call })

    const { batch } = def
    if (batch) {
      const request = call.sent === undefined ? params : { params, sent: call.sent }
      const batchAlready = async (read: ReadTables) => {
        const found = requestId ? await batchOfRequest(read, requestId, request) : null
        if (!found) return null
        const { id: proposalId, status } = found.proposal
        return {
          proposalId,
          itemId: found.itemId,
          items: found.items.length,
          lastItemId: found.lastItemId,
          ...(status === 'pending'
            ? {}
            : { closed: found.proposal.withdrawn ? 'withdrawn' : status }),
          made: batch.answer(parsed, found.items, true),
        }
      }
      const already = await batchAlready(options.store)
      if (already) return unwritten(already)
      await requireOpen(options.store, call, params)
      const { items, told } = await draftBatch(dryRunOf(current), def, parsed, call)
      const made: unknown = { ...(batch.answer(parsed, items) as object), ...told }
      if (call.dryRun)
        return unwritten({
          checked: true,
          made,
          changes: counted(items.flatMap((item) => item.preview)),
        })
      const own = requestId ? batchRequest(requestId, request) : null
      const { result, changes } = await transact(current, async (tx) => {
        const meanwhile = await batchAlready(tx)
        if (meanwhile) return meanwhile
        const { proposalId, itemIds } = await written(
          tx,
          items.map(({ at, ...item }) => ({
            ...item,
            ...(own ? { requestId: itemRequest(own, at) } : {}),
          })),
        )
        return {
          proposalId,
          itemId: itemIds[0]!,
          items: itemIds.length,
          lastItemId: itemIds.at(-1)!,
          made,
        }
      })
      if (changes.length > 0) recorded(params, changes)
      return { result, changes, runId }
    }

    const proposedAlready = async (already: ItemOfRequest) => {
      const { proposalId, item } = already
      const summary = heldBy(item, params)
      return unwritten({
        proposalId,
        itemId: item.itemId,
        ...(summary ? { summary } : {}),
        ...(await draftedAgain(dryRunOf(current), already)),
      })
    }
    if (requestId) {
      const already = await itemOfRequest(options.store, requestId, def.id)
      if (already) return proposedAlready(already)
    }
    await requireOpen(options.store, call, params)
    const draft = await draftCall(dryRunOf(current), def, params, parsed, call)
    const told = {
      ...(draft.summary ? { summary: draft.summary } : {}),
      ...(draft.made !== undefined ? { made: draft.made } : {}),
    }
    if (call.dryRun) return unwritten({ checked: true, ...told, changes: counted(draft.changes) })
    const { result, changes } = await transact(current, async (tx) => {
      const already = requestId ? await itemOfRequest(tx, requestId, def.id) : null
      if (already) return { already }
      const { proposalId, itemIds } = await written(tx, [
        {
          requestId,
          commandId: def.id,
          params: draft.params,
          preview: previewOf(draft.changes),
          makes: draft.makes,
        },
      ])
      return { already: null, proposalId, itemId: itemIds[0]! }
    })
    if (result.already) return proposedAlready(result.already)
    recorded(draft.params, changes)
    return {
      result: { proposalId: result.proposalId, itemId: result.itemId, ...told },
      changes,
      runId,
    }
  }

  function recordOf(
    run: Run,
    commandId: string,
    params: unknown,
    startedAt: number,
    changes: readonly RowChange[],
    effects: Iterable<RunEffect>,
  ): RunRecord {
    return {
      runId: run.runId,
      commandId,
      actor: run.actor,
      params,
      status: 'ok',
      hlc: run.hlc,
      timeZone: run.timeZone,
      tables: tablesOf(changes),
      effects: [...new Set(effects)],
      durationMs: now() - startedAt,
    }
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

  interface RunMode {
    preview: boolean
    propose?: CallOptions
  }

  async function runTop(id: string, params: unknown, execute: ExecuteOptions, mode: RunMode) {
    if (mode.preview) return runCommand(id, params, execute, mode)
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

  const withFiles = (def: AnyCommand, params: unknown, files: CallOptions['files']) =>
    files?.length && takesFiles(def) ? { ...(params as object), files } : params

  async function runCommand(
    id: string,
    given: unknown,
    execute: ExecuteOptions,
    mode: RunMode,
  ): Promise<{ result: unknown; changes: RowChange[]; runId: string; proposed?: boolean }> {
    const actor = execute.actor ?? 'user'
    const startedAt = now()
    let params = given
    let run: Run | null = null
    let done: { value: { result: unknown; changes: RowChange[]; runId: string }; record: RunRecord }
    try {
      const def = lookup(id)
      if (mode.propose && isExternal(actor) && def.ai === 'propose') {
        refuseInternal(def, given)
        params = withFiles(def, given, mode.propose.files)
      }
      const parsed = validateParams(def, params)
      if (def.isEnabled && !(await def.isEnabled(availability(actor)))) {
        throw new CommandError('unavailable', `${id} is not available right now`)
      }
      const proposing = isExternal(actor) && def.ai === 'propose'
      if (isExternal(actor)) {
        if (def.ai === 'never') {
          throw new CommandError('forbidden', `${id} is not available to ${actor}`)
        }
        if (proposing && !mode.propose) {
          throw new CommandError(
            'proposalRequired',
            `${id} from ${actor} must be proposed to the user (use bus.call)`,
          )
        }
      }
      // After the actor checks: a call that may not run learns nothing about blobs.
      const blobs =
        (await def.blobs?.(parsed, { store: options.store, commands: commandInfo })) ?? []
      for (const blobId of blobs) {
        if (services.blobs && !(await services.blobs.has(blobId))) {
          throw new CommandError('failed', `Blob ${blobId} hasn't been uploaded`)
        }
      }
      if (proposing && mode.propose && isExternal(actor)) {
        const proposed = await propose(def, params, parsed, actor, execute, mode.propose, startedAt)
        return { ...proposed, proposed: true }
      }
      if (!mode.preview && def.confirm) {
        const confirmed =
          (execute.confirmed === true && !isExternal(actor)) ||
          (await options.confirm?.({ commandId: id, params: parsed, actor })) === true
        if (!confirmed)
          throw new CommandError('confirmationRequired', `${id} needs your confirmation`)
      }
      if (mode.preview && (!def.writes || def.prepare)) {
        // Nothing to roll back: previewing it would really run it (an undo, a sync, a prepare's
        // network calls).
        throw new CommandError('unavailable', `${id} can't be previewed`)
      }
      const current = newRun(actor, execute)
      run = current
      if (def.prepare) {
        const context: PrepareContext = {
          store: options.store,
          settings: committedSettings,
          services,
          actor,
          progress: current.onProgress,
          signal: current.signal,
        }
        const prepared = await def.prepare(parsed, context)
        if (prepared !== undefined) current.prepared = JSON.parse(JSON.stringify(prepared))
      }
      let outcome: { result: unknown; changes: RowChange[] }
      if (!def.writes) {
        outcome = { result: await invoke(current, def, parsed), changes: [] }
      } else {
        outcome = await transact(current, () => invoke(current, def, parsed), {
          dryRun: mode.preview,
        })
      }
      if (!mode.preview && current.clearsHistory) await undo.clear()
      // A run that changed nothing (an idempotent repeat) leaves no undo step.
      // A file added stays: another note may use it by then.
      const undoable = outcome.changes.filter(
        ({ table, before }) =>
          table !== 'media' || (before !== null && !(before as Row<'media'>).deleted),
      )
      if (!mode.preview && def.writes && def.undo !== false && undoable.length > 0) {
        await undo.push({
          runId: current.runId,
          commandId: id,
          changes: undoable,
          ...(execute.undoScope ? { scope: execute.undoScope } : {}),
          at: current.at,
        })
      }
      done = {
        value: { ...outcome, runId: current.runId },
        record: recordOf(current, id, parsed, startedAt, outcome.changes, [
          ...effectsOf(def, parsed),
          ...current.effects,
        ]),
      }
    } catch (error) {
      if (!mode.preview) {
        const failure =
          error instanceof CommandError ? error : new CommandError('failed', String(error))
        emitRecord({
          runId: run?.runId ?? options.runIds.next(),
          commandId: id,
          actor,
          params,
          status: run ? 'failed' : 'rejected',
          error: { code: failure.code, message: failure.message },
          ...(run ? { hlc: run.hlc, timeZone: run.timeZone } : {}),
          tables: [],
          effects: [],
          durationMs: now() - startedAt,
        })
      }
      throw error
    }
    if (!mode.preview) emitRecord(done.record)
    return done.value
  }

  return {
    async execute(id, ...[params, execute]) {
      const { result } = await runTop(id, params, execute ?? {}, { preview: false })
      return result as never
    },
    async preview(id, ...[params, execute]) {
      const { result, changes } = await runTop(id, params, execute ?? {}, { preview: true })
      return { result: result as never, changes }
    },
    async query(id: QueryId, ...[params, queryOptions]: [unknown?, QueryOptions?]) {
      const def = queriesById.get(id)
      if (!def) throw new CommandError('unknownCommand', `No query ${id}`)
      const actor = queryOptions?.actor ?? 'user'
      if (isExternal(actor) && def.ai === 'never') {
        throw new CommandError('forbidden', `${id} is not available to ${actor}`)
      }
      const reads = queryOptions?.reads
      const ctx: QueryContext = {
        services,
        store: reads ?? options.store,
        settings: reads ? createSettingsReader(reads) : committedSettings,
        actor,
        commands: commandList,
        now: now(),
        timeZone: queryOptions?.timeZone ?? timeZone(),
        history: { steps: history.steps },
        renderer: createRenderer(
          isExternal(actor) || queryOptions?.paced ? createPace(nextTask) : UNPACED,
        ),
        dryRun: (proposal: ProposalRow) =>
          draftProposal(dryRunOf(newRun(proposal.source.actor, {})), proposal),
        inProposal: (proposal, read) =>
          readInProposal(dryRunOf(newRun(proposal.source.actor, {})), proposal, read),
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
      if ((result as { checked?: boolean }).checked) {
        const { summary, made, changes } = result as {
          summary?: string
          made?: unknown
          changes: Record<string, number>
        }
        return {
          status: 'checked',
          changes,
          ...(summary ? { summary } : {}),
          ...(made !== undefined ? { result: made } : {}),
        }
      }
      const { proposalId, itemId, items, lastItemId, closed, summary, made } = result as {
        proposalId: string
        itemId: string
        items?: number
        lastItemId?: string
        closed?: 'applied' | 'discarded' | 'withdrawn'
        summary?: string
        made?: unknown
      }
      return {
        status: 'proposed',
        proposalId,
        itemId,
        ...(items ? { items } : {}),
        ...(lastItemId ? { lastItemId } : {}),
        ...(closed ? { closed } : {}),
        ...(summary ? { summary } : {}),
        ...(made !== undefined ? { result: made } : {}),
      }
    },
    clearHistory: undo.clear,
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
