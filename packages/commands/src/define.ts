import type { Renderer } from './content/renderer.ts'
import type { Images, ToldImages } from './content/files.ts'
import type {
  Actor,
  IdGenerator,
  JsonValue,
  PreviewChange,
  ProposalRow,
  ReadTables,
  SchedulingChange,
  TableName,
  Transaction,
} from '@keiko/core'
import type { z } from 'zod'
import type { SettingsReader } from './settings/read.ts'
import type { Services } from './services.ts'

/** `propose`: the call becomes a proposal item; `never`: only a person may call it. */
export type AiAccess = 'run' | 'propose' | 'never'

/** What a run leaves the device to do after commit: interfaces follow these, not lists of ids. */
const runEffects = [
  'freesFiles',
  'endsImport',
  'syncAfter',
  'liveSync',
  'sync',
  'undo',
  'redo',
] as const
export type RunEffect = (typeof runEffects)[number]

const commandGroups = ['navigate', 'create', 'review', 'app', 'sync', 'settings'] as const
export type CommandGroup = (typeof commandGroups)[number]

/** The param it takes is `<kind>Id`. */
export type PickerKind = 'deck' | 'topic' | 'preset' | 'noteType'

export interface PaletteInfo {
  readonly group?: CommandGroup
  /** By default listed when it takes no params and needs no confirmation; `ui.*` only when set. */
  readonly listed?: boolean
  readonly picks?: PickerKind
  readonly account?: true
  readonly admin?: true
}

export type Schema = z.ZodType | undefined
export type ParamsIn<S extends Schema> = S extends z.ZodType ? z.input<S> : undefined
type ParamsOut<S extends Schema> = S extends z.ZodType ? z.output<S> : undefined

/** Structural subset of `AbortSignal`, so core code needs no DOM types. */
export interface Signal {
  readonly aborted: boolean
  readonly reason?: unknown
}

export interface Progress {
  done: number
  total?: number
  message?: string
}

export interface LongRun {
  progress(progress: Progress): void
  readonly signal: Signal
}

/** Reads see the run's own writes; the derived tables follow at commit. */
export type CommandStore = Omit<Transaction, 'changes' | 'step'>

export interface HistoryStep {
  runId: string
  commandId: string
  /** Wall-clock ms, not HLC. */
  at: number
  scope?: string
  subject?: string
  rows: { table: TableName; count: number }[]
}

/** `old`: left, older than `RECENT_STEP_MS` and not named; `changed`: dropped, its rows changed. */
type UndoOutcome =
  | { status: 'undone' | 'changed'; runId: string; commandId: string }
  | { status: 'old'; runId: string; commandId: string; at: number }

export interface UndoHistory {
  canUndo(): boolean
  canRedo(): boolean
  /** `scope`: only a run made in that interface; `runId`: only that run, however old. */
  undo(
    run?: LongRun,
    options?: { scope?: string | undefined; runId?: string | undefined },
  ): Promise<UndoOutcome | null>
  redo(
    run?: LongRun,
  ): Promise<{ status: 'redone' | 'changed'; runId: string; commandId: string } | null>
  steps(): { undo: HistoryStep[]; redo: HistoryStep[] }
  /** For a run that removed rows for good, which undoing an earlier run must not bring back. */
  clear(): void
}

export type KeysScope =
  'global' | 'home' | 'review' | 'browse' | 'cardEditor' | 'cardForm' | 'documentViewer' | 'askAi'

export interface SettingInfo {
  readonly key: string
  readonly section: string
  /** A fraction shown and typed as a percentage. */
  readonly unit?: 'percent'
}

export type CommandInfo = Pick<
  AnyCommand,
  | 'id'
  | 'title'
  | 'writes'
  | 'undo'
  | 'confirm'
  | 'ai'
  | 'long'
  | 'keys'
  | 'keysScope'
  | 'schema'
  | 'blobs'
  | 'reschedules'
>

/** Everything a command may use: no wall clock, no randomness, no UI. */
export interface CommandContext {
  readonly store: CommandStore
  readonly settings: SettingsReader
  readonly clock: {
    now(): number
    readonly hlc: string
    readonly timeZone: string
    /** 0, 1, 2… across the run, nested runs included: orders what it creates under one HLC. */
    order(): number
  }
  readonly ids: IdGenerator
  readonly actor: Actor
  /** The run applies or previews an AI/MCP proposal: material and summaries it writes say so. */
  readonly drafting: boolean
  /** In the same transaction and undo step. */
  execute(id: string, params?: unknown, options?: { proposalId?: string }): Promise<unknown>
  progress(progress: Progress): void
  readonly signal: Signal
  readonly history: UndoHistory
  readonly commands: ReadonlyMap<string, CommandInfo>
  readonly services: Services
  readonly renderer: Renderer
}

interface BlobContext {
  readonly store: ReadTables
  readonly commands: ReadonlyMap<string, CommandInfo>
}

/** It gates only top-level calls; commands run through `ctx.execute` skip it. */
export interface AvailabilityContext {
  readonly store: ReadTables
  readonly now: number
  readonly timeZone: string
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly history: UndoHistory
}

export type ImpactKind =
  | 'note'
  | 'reset'
  | 'dueDate'
  | 'move'
  | 'suspend'
  | 'unsuspend'
  | 'bury'
  | 'unbury'
  | 'flag'
  | 'reposition'
  | 'retag'
  | 'create'
  | 'material'
  | 'rename'
  | 'merge'
  | 'summary'
  | 'rewriteNote'
  | 'setting'
  | 'change'

export interface ImpactDescription {
  readonly kind: ImpactKind
  readonly creates?: TableName
}

export interface RescheduleReach {
  cards: number
  decks: number
}

export interface DraftItem {
  itemId: string
  changes: PreviewChange[]
  error: string | null
  rescheduled: RescheduleReach | null
}

export interface QueryContext {
  readonly services: Services
  readonly store: ReadTables
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly commands: readonly AnyCommand[]
  readonly now: number
  readonly timeZone: string
  readonly history: Pick<UndoHistory, 'steps'>
  readonly renderer: Renderer
  dryRun(proposal: ProposalRow): Promise<DraftItem[]>
  inProposal<R>(
    proposal: ProposalRow,
    read: (tables: ReadTables, drafts: DraftItem[]) => Promise<R>,
  ): Promise<R>
}

/** Runs before any transaction opens: nothing it does is undone if the run fails. */
export interface PrepareContext {
  readonly store: ReadTables
  readonly settings: SettingsReader
  readonly services: Services
  readonly actor: Actor
  progress(progress: Progress): void
  readonly signal: Signal
}

export interface BatchProblem {
  at: number
  message: string
}

export interface Batch {
  calls: { at: number; commandId: string; params: JsonValue }[]
  problems: BatchProblem[]
  told?: Record<string, unknown>
}

export interface BatchItem {
  at: number
  commandId: string
  params: JsonValue
  preview: PreviewChange[]
  leftOut?: boolean
}

export interface CommandDefinition<Id extends string, S extends Schema, R, P = undefined> {
  readonly id: Id
  readonly title: string
  readonly schema: S
  readonly writes: boolean
  readonly undo?: false
  /** From any caller; the AI may at most propose it. */
  readonly confirm?: true
  readonly ai: AiAccess
  readonly long?: true
  readonly background?: true
  readonly keys?: string
  readonly keysScope?: KeysScope
  readonly location?: string
  readonly options?: readonly JsonValue[]
  readonly range?: { readonly min: number; readonly max: number }
  readonly palette?: PaletteInfo
  readonly setting?: SettingInfo
  readonly effects?: readonly RunEffect[] | ((params: ParamsOut<S>) => readonly RunEffect[])
  /** A long run whose changes show at once rather than at commit (a chat's answer). */
  readonly liveChanges?: true
  isEnabled?(ctx: AvailabilityContext): boolean | Promise<boolean>
  /** The bus checks they're uploaded before a top-level call runs. */
  blobs?(params: ParamsOut<S>, read: BlobContext): readonly string[] | Promise<readonly string[]>
  /**
   * A create that may return an existing item returns its id under the param's key: proposals
   * redirect later items by comparing the two.
   */
  execute(params: ParamsOut<S>, ctx: CommandContext, prepared: P): Promise<R>
  /**
   * Network calls, made before the transaction opens: a transaction holds the whole library, so
   * nothing in it may wait on the network. A command with one can't be nested, previewed or
   * proposed.
   */
  prepare?(params: ParamsOut<S>, ctx: PrepareContext): Promise<P>
  /**
   * Runs in the proposal's dry run, before (`result` undefined) and after; a problem found only
   * after refuses the call. A `hidden` one is there without showing: it never refuses.
   */
  checkProposal?(
    params: ParamsOut<S>,
    result: NoInfer<R> | undefined,
    read: ReadTables,
    renderer: Renderer,
  ): Promise<
    readonly { code: string; message: string; subject?: string; size?: number; hidden?: true }[]
  >
  looks?: true
  /**
   * The params the proposal stores in place of the call's, made exact in its dry run (a search
   * becomes the cards it finds now). Never writes.
   */
  freeze?(
    params: ParamsOut<S>,
    ctx: CommandContext,
    images: Images,
  ): Promise<{ params: ParamsIn<S>; summary?: string; told?: ToldImages }>
  /**
   * The decks, presets and settings a change would leave, read before it runs, so interfaces can
   * count the cards it reschedules.
   */
  reschedules?(
    params: ParamsOut<S>,
    read: ReadTables,
    commands: ReadonlyMap<string, CommandInfo>,
  ): Promise<SchedulingChange>
  readonly batch?: {
    expand(
      params: ParamsOut<S>,
      ctx: Pick<CommandContext, 'store' | 'ids'>,
      images?: Images,
      idOf?: (id: string) => string,
    ): Promise<Batch>
    answer(params: ParamsOut<S>, items: readonly BatchItem[], retried?: boolean): NoInfer<R>
  }
  forAi?(result: NoInfer<R>): unknown
  value?(ctx: QueryContext): Promise<JsonValue>
  readonly impact?: ImpactDescription
}

// oxlint-disable-next-line typescript/no-explicit-any -- erased type for the heterogeneous registry
export type AnyCommand = CommandDefinition<string, Schema, any, any>

export function defineCommand<
  const Id extends string,
  S extends Schema = undefined,
  R = void,
  P = undefined,
>(
  definition: Omit<CommandDefinition<Id, S, R, P>, 'schema'> & { schema?: S },
): CommandDefinition<Id, S, R, P> {
  return { ...definition, schema: definition.schema as S }
}

export interface QueryDefinition<Id extends string, S extends Schema, R> {
  readonly id: Id
  readonly title: string
  readonly schema: S
  readonly ai: 'run' | 'never'
  readonly sources?: readonly ('chats' | 'history')[]
  cites?(result: R): { materialId: string; title: string } | undefined
  run(params: ParamsOut<S>, ctx: QueryContext): Promise<R>
  forAi?(result: R, actor: 'ai' | 'mcp'): unknown
}

// oxlint-disable-next-line typescript/no-explicit-any -- erased type for the heterogeneous registry
export type AnyQuery = QueryDefinition<string, Schema, any>

export function defineQuery<const Id extends string, S extends Schema = undefined, R = void>(
  definition: Omit<QueryDefinition<Id, S, R>, 'schema' | 'ai'> & {
    schema?: S
    ai?: 'run' | 'never'
  },
): QueryDefinition<Id, S, R> {
  return { ai: 'run', ...definition, schema: definition.schema as S }
}
