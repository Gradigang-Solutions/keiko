import {
  isSynced,
  ownFields,
  redirectIds,
  returnedIdRedirects,
  reportError,
  sameJson,
  type Actor,
  type HlcClock,
  type IdGenerator,
  type JsonValue,
  type PreviewChange,
  type ProposalRow,
  type ReadTables,
  type Row,
  type RowChange,
  type Store,
  type TableName,
  type Transaction,
  type WritableTable,
} from '@keiko/core'
import { isExternal } from './actors.ts'
import type {
  AnyCommand,
  AnyQuery,
  AvailabilityContext,
  CommandContext,
  CommandInfo,
  CommandStore,
  DraftItem,
  HistoryStep,
  LongRun,
  PrepareContext,
  Progress,
  QueryContext,
  RunEffect,
  Services,
  Signal,
  UndoHistory,
} from './define.ts'
import { subjectOf } from './app/steps.ts'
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
import { writeProposal } from './proposal/commands.ts'
import { rescheduleReach } from './review/queries.ts'
import { createSettingsReader } from './settings/read.ts'
import { validateParams } from './validate.ts'

export interface ExecuteOptions {
  /** Who is calling. Defaults to `user`. */
  actor?: Actor
  /** The user already confirmed this command in the interface (`confirm` commands). */
  confirmed?: boolean
  /**
   * The interface whose step this is (`review:<sessionId>`): an undo given that scope takes back
   * only its steps, so Review's Undo never reaches a change made elsewhere.
   */
  undoScope?: string
  signal?: Signal
  onProgress?: (progress: Progress) => void
}

export interface QueryOptions {
  actor?: Actor
  /**
   * Read through this instead of the library: a view of it, such as one that records which
   * tables a query reads so an interface can run it again when those change.
   */
  reads?: ReadTables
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

/** One command run, as reported to `onRun` listeners: what interfaces and logs follow. */
export interface RunRecord {
  runId: string
  commandId: string
  actor: Actor
  params: unknown
  status: 'ok' | 'rejected' | 'failed'
  error?: { code: string; message: string }
  /** HLC timestamp and time zone of the run; absent when it was rejected before running. */
  hlc?: string
  timeZone?: string
  /** The tables its writes changed (an undo's and a redo's included), the derived ones aside. */
  tables: TableName[]
  /** What it leaves the device to do: its command's effects and those of the ones it ran. */
  effects: RunEffect[]
  durationMs: number
  /** For an AI/MCP call that became a proposal: the call's options. */
  proposal?: CallOptions
}

export interface BusOptions {
  /** The library. */
  store: Store
  deviceId: string
  clock: HlcClock
  /** Backs `ctx.ids`. */
  ids: IdGenerator
  /** Run ids. */
  runIds: IdGenerator
  /** Wall clock for runs, durations and query time; commands see it only through `ctx.clock`. */
  now?: () => number
  /** IANA time zone of the device. Read once per run. */
  timeZone?: () => string
  /** Asks the user to confirm a `confirm` command. Without it, they need `confirmed`. */
  confirm?: (request: ConfirmationRequest) => Promise<boolean>
  services?: Services
  commands?: readonly AnyCommand[]
  queries?: readonly AnyQuery[]
  undoLimit?: number
  /**
   * Keep the undo history in the library's meta (never synced), so it outlives a reload, starting
   * from what was kept (`loadUndoHistory`).
   */
  undoHistory?: KeptHistory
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
/** Params that ask a paged query for a page (paging.ts): a `limit`, or a `cursor`. */
export type AsksPage = { limit: number } | { cursor: string }

/** What AI and MCP adapters get back from `bus.call`. */
export type CallOutcome =
  | { status: 'done'; result: unknown }
  /** A `propose` command from AI/MCP: stored as a proposal item for the user to accept. */
  | {
      status: 'proposed'
      proposalId: string
      itemId: string
      /** What the change found as it was made exact (`freeze`): "The query matched 674 cards." */
      summary?: string
      /**
       * What the command returned in its preview, as it will on applying: the ids a create makes
       * (`topicId`), for later changes in the proposal to name.
       */
      result?: unknown
    }
  /** A `dryRun` call: what the change would be, proposed nowhere. */
  | {
      status: 'checked'
      summary?: string
      result?: unknown
      /** How many rows it would write, by table (`notes`, `topics`). */
      changes: Record<string, number>
    }

export interface CallOptions {
  /** Add to this pending proposal instead of starting a new one (one proposal per AI turn). */
  proposalId?: string
  /**
   * When `proposalId` has closed (withdrawn, applied, rejected), start a new proposal instead of
   * refusing: an answer's own proposal, which the model doesn't name.
   */
  startIfClosed?: boolean
  chatId?: string
  /** The task of the chat whose answer calls: a proposal it starts keeps it (`source.task`). */
  task?: string
  /** The MCP client calling, by the name it registered with: its proposals say where they came from. */
  client?: string
  /** The caller's id for this call: a retry with the same one doesn't propose the change twice. */
  requestId?: string
  /** Check the change as a proposal would make it (its query resolved), and store nothing. */
  dryRun?: boolean
}

export interface Bus {
  execute<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<CommandMap[K]['result']>
  /** Runs the command in a rolled-back transaction: its result, and the rows it would change. */
  preview<K extends CommandId>(
    id: K,
    ...args: ExecuteArgs<CommandMap[K]['params']>
  ): Promise<{ result: CommandMap[K]['result']; changes: RowChange[] }>
  /** A page of a paged query's list: the params name a `limit` or a `cursor` (paging.ts). */
  query<K extends PagedQueryId>(
    id: K,
    params: NonNullable<QueryMap[K]['params']> & AsksPage,
    options?: QueryOptions,
  ): Promise<QueryMap[K]['page']>
  query<K extends QueryId>(
    id: K,
    ...args: QueryArgs<QueryMap[K]['params']>
  ): Promise<QueryMap[K]['result']>
  /**
   * For AI and MCP adapters, which call commands by id with untyped params. Commands that change
   * the user's data are validated and previewed, then proposed to the user rather than run.
   */
  call(
    actor: 'ai' | 'mcp',
    id: string,
    params: unknown,
    options?: CallOptions,
  ): Promise<CallOutcome>
  onRun(listener: (record: RunRecord) => void): () => void
  /** Top-level commands as they start, progress and end (previews aren't reported). */
  onActivity(listener: (activity: Activity) => void): () => void
  /** Empties the undo history (the library was replaced); resolves once that's kept. */
  clearHistory(): Promise<void>
}

/** An undoable run: the rows it changed, as they were before it and as it left them. */
interface HistoryEntry {
  runId: string
  commandId: string
  changes: RowChange[]
  /** The interface it was made in, when it said (`ExecuteOptions.undoScope`). */
  scope?: string
  /** This device's wall-clock time when the run was made. */
  at: number
}

/**
 * How long a step stays within an undo's reach as it's asked for (⌘Z, the palette): an older one
 * is out of mind, undone only when named (`app.undo`'s `runId`, from Settings → History).
 */
export const RECENT_STEP_MS = 10 * 60_000

/**
 * Where a device keeps its undo history: the library's meta, which never syncs. The index (both
 * stacks' run ids) under `UNDO_HISTORY`, and each entry under its own key, written once.
 */
export const UNDO_HISTORY = 'undoHistory'
const entryKey = (runId: string) => `${UNDO_HISTORY}:${runId}`
const HISTORY_FORMAT = 6

/** The undo history a device kept, read back (`loadUndoHistory`). */
export interface KeptHistory {
  undo: HistoryEntry[]
  redo: HistoryEntry[]
}

/** Reads the undo history the library keeps; an index of another format is dropped. */
export async function loadUndoHistory(store: Store): Promise<KeptHistory> {
  const index = (await store.meta(UNDO_HISTORY)) as
    { v: number; undo: string[]; redo: string[] } | undefined
  if (index?.v !== HISTORY_FORMAT) return { undo: [], redo: [] }
  const read = async (runIds: string[]) => {
    const entries: HistoryEntry[] = []
    for (const runId of runIds) {
      const entry = await store.meta(entryKey(runId))
      if (entry !== undefined) entries.push(entry as unknown as HistoryEntry)
    }
    return entries
  }
  return { undo: await read(index.undo), redo: await read(index.redo) }
}

/**
 * Whether the synced rows of a step's changes hold what `side` says (the device's own tables
 * aside: only this device writes them, some in runs that leave no step, a reveal in Review). A
 * row's derived fields aren't its data (a card's copy of its note's tags follows the note, which a
 * sync or another step may retag): they're left out, and `derive` puts them right after the write
 * back.
 */
async function holds(tx: Transaction, changes: readonly RowChange[], side: 'before' | 'after') {
  const byTable = new Map<TableName, RowChange[]>()
  for (const change of changes) {
    if (!isSynced(change.table)) continue
    const list = byTable.get(change.table) ?? []
    list.push(change)
    byTable.set(change.table, list)
  }
  for (const [table, list] of byTable) {
    const rows = await tx.getMany(
      table,
      list.map((change) => change.id),
    )
    const differs = (change: RowChange, row: object | null) =>
      !sameJson(ownFields(table, row), ownFields(table, change[side]))
    if (list.some((change, i) => differs(change, rows[i] ?? null))) return false
  }
  return true
}

interface Run {
  runId: string
  /** Next position in the run: `ctx.clock.order()`. */
  order: number
  actor: Actor
  hlc: string
  /**
   * This device's wall-clock time when the run started. Not the HLC's time: that follows the
   * fastest clock among devices, and would date this device's work in the future.
   */
  at: number
  timeZone: string
  tx: Transaction | null
  signal: Signal
  onProgress: (progress: Progress) => void
  /** The run asked for the undo history to go once it commits (`ctx.history.clear`). */
  clearsHistory?: boolean
  /** What the command's `prepare` returned (see `CommandDefinition.prepare`). */
  prepared?: JsonValue
  /** The effects of the commands it ran inside it (`ctx.execute`). */
  effects: Set<RunEffect>
}

/** A command's declared effects for these params. */
export function effectsOf(def: AnyCommand, params: unknown): readonly RunEffect[] {
  const { effects } = def
  return typeof effects === 'function' ? effects(params) : (effects ?? [])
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

/** Services that reach the network: never used inside a transaction (see `withoutNetwork`). */
const networkServices = ['ai', 'account', 'auth', 'sync'] as const

/**
 * The services as a command's transaction gets them: a network one throws when used, since the
 * transaction holds the whole library meanwhile (data.md §3, decision 2). Its calls go in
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

/** The tables changes touched, for a run record. */
const tablesOf = (changes: readonly RowChange[]) => [
  ...new Set(changes.map((change) => change.table)),
]

/** A row change as a proposal shows it: plain JSON. */
const previewOf = (changes: readonly RowChange[]): PreviewChange[] =>
  JSON.parse(
    JSON.stringify(changes.map(({ table, id, before, after }) => ({ table, id, before, after }))),
  ) as PreviewChange[]

/**
 * `params` with the ids a create returned that it made (`created`) and wasn't given, under the
 * keys it returned them as, when its params take them.
 */
function pinnedIds(
  def: AnyCommand,
  params: JsonValue,
  result: unknown,
  created: ReadonlySet<string>,
): JsonValue {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return params
  if (!result || typeof result !== 'object') return params
  let pinned = params
  for (const [key, value] of Object.entries(result)) {
    if (!key.endsWith('Id') || typeof value !== 'string' || !created.has(value)) continue
    if (key in pinned) continue
    const next = { ...pinned, [key]: value }
    try {
      validateParams(def, next)
      pinned = next
    } catch (error) {
      // Not a param it takes: left as it was.
      if (!(error instanceof CommandError)) throw error
    }
  }
  return pinned
}

/**
 * The rows changed since `earlier` (a snapshot of `tx.changes()`): each as it was then (or
 * before the transaction) and as it is now.
 */
function changedSince(earlier: readonly RowChange[], latest: readonly RowChange[]): RowChange[] {
  const then = new Map(earlier.map((change) => [`${change.table}\0${change.id}`, change.after]))
  return latest.flatMap((change) => {
    const key = `${change.table}\0${change.id}`
    const before = then.has(key) ? then.get(key)! : change.before
    return sameJson(before, change.after) ? [] : [{ ...change, before }]
  })
}

export function createBus(options: BusOptions): Bus {
  const commandList = options.commands ?? registeredCommands
  const queryList = options.queries ?? registeredQueries
  const commandsById = new Map(commandList.map((c) => [c.id, c]))
  const queriesById = new Map(queryList.map((q) => [q.id, q]))
  const commandInfo: ReadonlyMap<string, CommandInfo> = commandsById
  const now = options.now ?? (() => Date.now())
  const timeZone = options.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const services = options.services ?? {}
  const undoLimit = options.undoLimit ?? 100
  const listeners = new Set<(record: RunRecord) => void>()
  const activityListeners = new Set<(activity: Activity) => void>()
  let activityKeys = 0
  const onListenerError = options.onListenerError ?? reportError
  const keeps = options.undoHistory !== undefined
  const undoStack: HistoryEntry[] = [...(options.undoHistory?.undo ?? [])]
  const redoStack: HistoryEntry[] = [...(options.undoHistory?.redo ?? [])]
  /** Entries written under their own key (each once: a big one isn't written again). */
  const written = new Set([...undoStack, ...redoStack].map((entry) => entry.runId))

  /**
   * Saves the history as it is now, after the change that made it so has committed; one save
   * after another. New entries first, then the index, then entries neither stack holds go.
   */
  let saving = Promise.resolve()
  function keepHistory(): Promise<void> {
    if (!keeps) return saving
    const entries = [...undoStack, ...redoStack]
    const index = {
      v: HISTORY_FORMAT,
      undo: undoStack.map((entry) => entry.runId),
      redo: redoStack.map((entry) => entry.runId),
    }
    const { store } = options
    saving = saving
      .then(async () => {
        for (const entry of entries) {
          if (written.has(entry.runId)) continue
          await store.setMeta(entryKey(entry.runId), entry as unknown as JsonValue)
          written.add(entry.runId)
        }
        await store.setMeta(UNDO_HISTORY, index)
        const live = new Set(entries.map((entry) => entry.runId))
        for (const runId of [...written].filter((id) => !live.has(id))) {
          await store.setMeta(entryKey(runId), undefined)
          written.delete(runId)
        }
      })
      .catch((error: unknown) => onListenerError(error))
    return saving
  }

  const committedSettings = createSettingsReader(options.store)

  /**
   * A transaction on the library for a run: its writes take the run's HLC. With a long run,
   * `derive` reports its progress to it and stops when it's cancelled: the whole transaction
   * rolls back, and the caller gets `cancelled`. A run cancelled by the time its command returns
   * rolls back too, so a cancel the work didn't see in time still keeps nothing.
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
   * Writes back what an entry's run changed (`side`: before for an undo, after for a redo), as a
   * run of its own: a new HLC, so it syncs and wins like any change. Unless its rows no longer
   * hold what it left them as: something changed them since (another device's edit a sync
   * brought, a run that leaves no step), which writing them back would overwrite. Then it writes
   * nothing and returns false.
   */
  async function restore(entry: HistoryEntry, side: 'before' | 'after', long?: LongRun) {
    const run = newRun(
      'user',
      long ? { signal: long.signal, onProgress: (progress) => long.progress(progress) } : {},
    )
    const startedAt = now()
    const { result: restored, changes } = await transact(run, async (tx) => {
      if (!(await holds(tx, entry.changes, side === 'before' ? 'after' : 'before'))) return false
      for (const change of side === 'before' ? entry.changes.toReversed() : entry.changes) {
        const row = change[side]
        const table = change.table as WritableTable
        if (row) await tx.put(table, row as Row<WritableTable>)
        else await tx.delete(table, change.id)
      }
      return true
    })
    if (!restored) return false
    emitRecord({
      runId: run.runId,
      commandId: side === 'before' ? 'app.undo' : 'app.redo',
      actor: 'user',
      params: null,
      status: 'ok',
      // The step's rows written back: the command's own run (`app.undo`) carries its effect.
      effects: [],
      hlc: run.hlc,
      timeZone: run.timeZone,
      tables: tablesOf(changes),
      durationMs: now() - startedAt,
    })
    return true
  }

  /** A step as `app.history.list` shows it: what it changed, named, and its rows by table. */
  function stepOf(entry: HistoryEntry): HistoryStep {
    const counts = new Map<TableName, number>()
    for (const change of entry.changes) {
      counts.set(change.table, (counts.get(change.table) ?? 0) + 1)
    }
    const subject = subjectOf(entry.changes)
    return {
      runId: entry.runId,
      commandId: entry.commandId,
      at: entry.at,
      ...(entry.scope ? { scope: entry.scope } : {}),
      ...(subject ? { subject } : {}),
      rows: [...counts].map(([table, count]) => ({ table, count })),
    }
  }

  const history: UndoHistory = {
    clear() {
      undoStack.length = 0
      redoStack.length = 0
      void keepHistory()
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    async undo(long, { scope, runId } = {}) {
      const entry = undoStack.at(-1)
      if (!entry) return null
      if (scope !== undefined && entry.scope !== scope) return null
      if (runId !== undefined && entry.runId !== runId) return null
      const step = { runId: entry.runId, commandId: entry.commandId }
      // A step out of mind isn't taken back as an undo is asked for, only when it's named. A
      // screen's own Undo (scoped) reaches only the steps made on it, which it shows.
      if (runId === undefined && scope === undefined && now() - entry.at > RECENT_STEP_MS) {
        return { status: 'old', ...step, at: entry.at }
      }
      undoStack.pop()
      let restored: boolean
      try {
        restored = await restore(entry, 'before', long)
      } catch (error) {
        undoStack.push(entry)
        throw error
      }
      // Changed since, it can't be undone: it leaves the history.
      if (restored) redoStack.push(entry)
      await keepHistory()
      return { status: restored ? 'undone' : 'changed', ...step }
    },
    async redo(long) {
      const entry = redoStack.pop()
      if (!entry) return null
      let restored: boolean
      try {
        restored = await restore(entry, 'after', long)
      } catch (error) {
        redoStack.push(entry)
        throw error
      }
      if (restored) undoStack.push(entry)
      await keepHistory()
      return {
        status: restored ? 'redone' : 'changed',
        runId: entry.runId,
        commandId: entry.commandId,
      }
    },
    steps: () => ({
      undo: undoStack.toReversed().map(stepOf),
      redo: redoStack.toReversed().map(stepOf),
    }),
  }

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
      signal: execute.signal ?? NEVER_ABORTED,
      onProgress: execute.onProgress ?? (() => {}),
    }
  }

  /** The store a command sees: its run's transaction, or reads alone for a command that doesn't write. */
  function commandStore(run: Run, commandId: string): CommandStore {
    const tx = run.tx
    if (tx) return tx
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
    // A command the caller couldn't run directly stays out of reach through another one
    // (proposing is fine: an assistant's nested calls only happen inside a proposal's preview).
    if (isExternal(run.actor) && def.ai === 'never') {
      throw new CommandError('forbidden', `${id} is not available to ${run.actor}`)
    }
    const result = await invoke(run, def, parsed, proposalId)
    for (const effect of effectsOf(def, parsed)) run.effects.add(effect)
    return result
  }

  /**
   * An AI/MCP call to a `propose` command: dry-runs it for the preview, then stores it as a
   * proposal item instead of applying it.
   */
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
    let stored = params as JsonValue
    let summary: string | undefined
    let made: unknown
    // The ids it makes, for later items to name: rows it creates, an id it was given that a
    // create resolved to another.
    let makes: string[] = []
    // The new item is previewed on top of the proposal's earlier included items, in order, so
    // it can build on them (a card in a deck the same proposal creates).
    const { result: preview } = await transact(
      current,
      async (tx) => {
        const given = call.proposalId ? await tx.get('proposals', call.proposalId) : undefined
        // A closed proposal takes no more changes: the call is refused, or starts a new one.
        const earlier = given?.status === 'pending' ? given : undefined
        // Items refer to what earlier ones created; a create that found the thing already there
        // (a deck by name) returns another id, and later items follow it.
        const redirects = new Map<string, string>()
        for (const item of earlier?.items ?? []) {
          const itemDef = item.status === 'accepted' ? commandsById.get(item.commandId) : undefined
          if (!itemDef) continue
          try {
            const itemParams = redirectIds(item.params, redirects)
            const result = await invoke(current, itemDef, validateParams(itemDef, itemParams))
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
        const before = tx.changes()
        // Made exact on the library as the earlier items leave it: what's stored is what applies.
        const frozen = def.freeze ? await def.freeze(parsed, contextFor(current, def.id)) : null
        stored = (frozen?.params ?? params) as JsonValue
        summary = frozen?.summary
        const redirected =
          redirects.size || frozen ? validateParams(def, redirectIds(stored, redirects)) : parsed
        // What an AI or MCP writes is checked before the user sees it (a card's quality): a
        // problem the change brings refuses the call, so the caller can fix it; one that was
        // there before (an edit to a note that already broke a rule) doesn't.
        const check = def.checkProposal
        const prior = check ? await check(redirected, undefined, tx) : []
        const result = await invoke(current, def, redirected)
        made = result
        const after = check ? await check(redirected, result, tx) : []
        const brought = after.find(
          (problem) => !prior.some((p) => p.code === problem.code && p.subject === problem.subject),
        )
        if (brought) throw new CommandError('failed', brought.message)
        const changes = changedSince(before, tx.changes())
        // An id it made that the call didn't choose is stored with it (`deckId`), as a caller
        // choosing it would: applying makes that one, which later changes name, even once an
        // edit changes what it's made from (a deck's name).
        const created = new Set(changes.filter((c) => c.before === null).map((c) => c.id))
        stored = pinnedIds(def, stored, result, created)
        makes = [
          ...new Set([
            ...changes.filter((change) => change.before === null).map((change) => change.id),
            ...returnedIdRedirects(redirected, result).keys(),
          ]),
        ]
        return changes
      },
      { dryRun: true },
    )
    if (call.dryRun) {
      return {
        result: {
          checked: true,
          ...(summary ? { summary } : {}),
          ...(made !== undefined ? { made } : {}),
          changes: preview.reduce<Record<string, number>>((counts, change) => {
            counts[change.table] = (counts[change.table] ?? 0) + 1
            return counts
          }, {}),
        },
        changes: [],
        runId: current.runId,
      }
    }
    const { result, changes } = await transact(current, async (tx) =>
      writeProposal(tx, options.ids, current.at, {
        proposalId: call.proposalId,
        ...(call.startIfClosed ? { startIfClosed: true } : {}),
        requestId: call.requestId,
        source: {
          actor,
          chatId: call.chatId ?? null,
          ...(call.client ? { client: call.client } : {}),
          ...(call.task ? { task: call.task } : {}),
        },
        commandId: def.id,
        params: stored,
        preview: previewOf(preview),
        makes,
      }),
    )
    emitRecord({
      // Proposed, nothing of the change happened: only the proposal was stored.
      ...recordOf(current, def.id, stored, startedAt, changes, []),
      proposal: call,
    })
    return {
      result: {
        ...result,
        ...(summary ? { summary } : {}),
        ...(made !== undefined ? { made } : {}),
      },
      changes,
      runId: current.runId,
    }
  }

  /**
   * A proposal's items run in order on the library as it is now, rolled back: its included items,
   * each on top of the ones before it as applying runs them, then those left out after them (what
   * each would do if included). An item that can't run says why; the later ones still run.
   */
  async function dryRunProposal(proposal: ProposalRow): Promise<DraftItem[]> {
    const run = newRun(proposal.source.actor, {})
    const drafts = new Map<string, DraftItem>()
    const ordered = [
      ...proposal.items.filter((item) => item.status === 'accepted'),
      ...proposal.items.filter((item) => item.status !== 'accepted'),
    ]
    await transact(
      run,
      async (tx) => {
        const redirects = new Map<string, string>()
        for (const item of ordered) {
          const before = tx.changes()
          let error: string | null = null
          let rescheduled: DraftItem['rescheduled'] = null
          try {
            const def = commandsById.get(item.commandId)
            // Items come from synced data: one applying would refuse fails here too.
            if (def?.ai !== 'propose') {
              throw new CommandError('failed', `${item.commandId} can't be applied from a proposal`)
            }
            const params = redirectIds(item.params, redirects)
            const parsed = validateParams(def, params)
            rescheduled = await rescheduleReach(def, parsed, tx, commandInfo)
            const result = await invoke(run, def, parsed)
            for (const [from, to] of returnedIdRedirects(params, result)) redirects.set(from, to)
          } catch (failure) {
            if (!(failure instanceof CommandError)) throw failure
            error = failure.message
          }
          drafts.set(item.itemId, {
            itemId: item.itemId,
            changes: previewOf(changedSince(before, tx.changes())),
            error,
            rescheduled,
          })
        }
      },
      { dryRun: true },
    )
    return proposal.items.map((item) => drafts.get(item.itemId)!)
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

  /** A top-level run, reported to activity listeners while it runs (a preview isn't). */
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

  async function runCommand(
    id: string,
    params: unknown,
    execute: ExecuteOptions,
    mode: RunMode,
  ): Promise<{ result: unknown; changes: RowChange[]; runId: string; proposed?: boolean }> {
    const actor = execute.actor ?? 'user'
    const startedAt = now()
    let run: Run | null = null
    let done: { value: { result: unknown; changes: RowChange[]; runId: string }; record: RunRecord }
    try {
      const def = lookup(id)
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
        // Nothing to roll back: previewing it would really run it (an undo, a sync, the network
        // calls of a prepare step).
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
      if (!mode.preview && current.clearsHistory) {
        undoStack.length = 0
        redoStack.length = 0
        await keepHistory()
      }
      // A run that changed nothing (an idempotent repeat) leaves no undo step.
      if (!mode.preview && def.writes && def.undo !== false && outcome.changes.length > 0) {
        undoStack.push({
          runId: current.runId,
          commandId: id,
          changes: outcome.changes,
          ...(execute.undoScope ? { scope: execute.undoScope } : {}),
          at: current.at,
        })
        if (undoStack.length > undoLimit) undoStack.shift()
        redoStack.length = 0
        await keepHistory()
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
        timeZone: timeZone(),
        history: { steps: history.steps },
        dryRun: dryRunProposal,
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
      const { proposalId, itemId, summary, made } = result as {
        proposalId: string
        itemId: string
        summary?: string
        made?: unknown
      }
      return {
        status: 'proposed',
        proposalId,
        itemId,
        ...(summary ? { summary } : {}),
        ...(made !== undefined ? { result: made } : {}),
      }
    },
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
