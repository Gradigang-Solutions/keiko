import type { AgentTools, Ai } from '@keiko/ai'
import type { AnkiExport, AnkiPackage } from '@keiko/anki'
import type {
  Actor,
  IdGenerator,
  JsonValue,
  PreviewChange,
  ProposalRow,
  ReadTables,
  SchedulingChange,
  SyncRow,
  TableName,
  Transaction,
} from '@keiko/core'
import type { z } from 'zod'
import type { SettingsReader } from './settings/read.ts'
import type { DeviceChats } from '@keiko/data'
import type { Answers } from './ai/answers.ts'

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
}

export type Schema = z.ZodType | undefined
export type ParamsIn<S extends Schema> = S extends z.ZodType ? z.input<S> : undefined
export type ParamsOut<S extends Schema> = S extends z.ZodType ? z.output<S> : undefined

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
export type CommandStore = Omit<Transaction, 'changes'>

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
export type UndoOutcome =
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

export interface CommandInfo {
  readonly id: string
  readonly title: string
  readonly writes: boolean
  readonly undo?: false
  readonly confirm?: true
  readonly ai: AiAccess
  readonly long?: true
  readonly keys?: string
  readonly keysScope?: KeysScope
  readonly schema?: z.ZodType | undefined
  blobs?(params: unknown, read: BlobContext): readonly string[] | Promise<readonly string[]>
  reschedules?(
    params: unknown,
    read: ReadTables,
    commands: ReadonlyMap<string, CommandInfo>,
  ): Promise<SchedulingChange>
}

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
}

export interface BlobService {
  has(blobId: string): Promise<boolean>
  /** Fetched from the account's files when this device has none; null when it can't be had. */
  bytes?(blobId: string): Promise<Uint8Array | null>
}

export interface DocumentService {
  pages(blobId: string): Promise<string[]>
}

export interface SyncService {
  /** `replaced`: the server's library was replaced while this device has changes. */
  run(): Promise<{ status: 'synced' | 'replaced'; incoming: number; pushed: number }>
  /** The replaced library is kept on this device as an earlier version. */
  download(): Promise<{ backupId: string }>
  /** A new generation, which other devices download; the server keeps the old one as a backup. */
  upload(): Promise<{ generation: string }>
  /** Every row becomes this device's again, to push wherever it syncs next. */
  leaveAccount(): Promise<void>
  /**
   * Backs up the current library on this device; `remote` then uploads it. A library that has
   * synced with an account can only be replaced with `remote`.
   */
  replaceLibrary(
    rows: readonly SyncRow[],
    options: {
      remote: boolean
      reason?: ReplaceReason
      progress?: (progress: Progress) => void
      signal?: Signal
      /** Called once the checks that need no files have passed. */
      keepFiles?: () => Promise<void>
    },
  ): Promise<{ replaced: boolean; rows: number; backupId?: string }>
  status(): Promise<{
    /** `blocked`: the server holds a library this app can't read (update Keiko). */
    state: 'idle' | 'syncing' | 'replaced' | 'blocked'
    reason?: string
    generation: string | null
    pending: number
    lastSyncedAt: number | null
    progress?: { step: SyncStepName; done: number; total: number | null } | null
  }>
}

type SyncStepName = 'download' | 'prepare' | 'media' | 'upload'

/** Each import step opens the uploaded package; the service keeps it open between steps. */
export interface AnkiService {
  open(blobId: string): Promise<AnkiPackage>
  /** One write per batch where the platform can. Content-addressed; ids in order. */
  storeMedia(files: readonly Uint8Array[]): Promise<string[]>
  release(blobId: string): Promise<void>
}

/** Refusals are `AccountError`s, `reason` `freshSignIn` when the action needs a recent sign-in. */
export interface AccountService {
  /** Needs a fresh sign-in. */
  deleteAccount(): Promise<void>
  removeDevice(deviceId: string): Promise<void>
  listDevices(): Promise<
    { deviceId: string; name: string; platform: string; lastSyncAt: number | null }[]
  >
  listConnections(): Promise<{
    endpoint: string
    connections: { clientId: string; name: string; connectedAt: number }[]
  }>
  removeConnection(clientId: string): Promise<void>
  registerDevice(device: { deviceId: string; name: string; platform: string }): Promise<void>
  updateProfile(profile: { name?: string; image?: string | null }): Promise<void>
  /** A public, absolute URL: other devices and apps show it without a session. */
  pictureUrl(userId: string, hash: string): Promise<string>
}

export interface SignedInAccount {
  userId: string
  name: string
  email: string | null
  image: string | null
}

/** Signing in is the interface's ceremony, not a command: it can wait on the user for minutes. */
export interface AuthService {
  /** The browser may hold several accounts' sessions; the others stay. */
  signOut(userId: string): Promise<void>
}

export type Route =
  | { screen: 'home' }
  | { screen: 'decks' }
  | { screen: 'deck'; deckId: string }
  | { screen: 'topics'; deckId?: string }
  | { screen: 'topic'; topicId: string }
  | { screen: 'material'; materialId: string }
  | { screen: 'browse'; query?: string }
  | { screen: 'stats' }
  | { screen: 'settings'; section?: SettingsSection }
  | { screen: 'noteType'; noteTypeId: string }
  | { screen: 'more' }
  | { screen: 'ai'; chatId?: string }

export interface UiService {
  navigate(route: Route): void
  canGoBack(): boolean
  back(): void
  setView(name: 'home.deckSort', value: DeckSort): void
  act(action: UiAction): void
}

export const settingsSections = [
  'general',
  'review',
  'ai',
  'aiLog',
  'appearance',
  'noteTypes',
  'shortcuts',
  'sync',
  'connectedApps',
  'data',
] as const
export type SettingsSection = (typeof settingsSections)[number]

export const searchFilters = ['all', 'cards', 'topics', 'decks'] as const
export type SearchFilter = (typeof searchFilters)[number]

export const statsRanges = ['1m', '3m', 'ytd', '1y', 'all'] as const
export type StatsRange = (typeof statsRanges)[number]

export function statsRangeDays(range: StatsRange, today: string): number | null {
  if (range === 'all') return null
  if (range !== 'ytd') return { '1m': 30, '3m': 90, '1y': 365 }[range]
  const start = Date.parse(`${today.slice(0, 4)}-01-01T00:00:00Z`)
  return Math.round((Date.parse(`${today}T00:00:00Z`) - start) / 86_400_000) + 1
}

export const browseColumns = [
  'front',
  'tags',
  'status',
  'due',
  'position',
  'lapses',
  'deck',
  'interval',
] as const
export type BrowseColumn = (typeof browseColumns)[number]

export const browseOrders = [
  'created',
  'due',
  'position',
  'front',
  'deck',
  'interval',
  'lapses',
] as const
export type BrowseOrder = (typeof browseOrders)[number]

export const topicFilters = ['all', 'with', 'without'] as const
export type TopicFilter = (typeof topicFilters)[number]

export const topicOrders = [
  'mastery',
  'name',
  'cards',
  'due',
  'materials',
  'recent',
  'studied',
] as const
export type TopicOrder = (typeof topicOrders)[number]

export const topicViews = ['grid', 'list'] as const
export type TopicView = (typeof topicViews)[number]

export const editorModes = ['write', 'split', 'preview'] as const
export type EditorMode = (typeof editorModes)[number]

/** The interface holds the state these act on; with no value, they act on what the screen shows. */
export type UiAction =
  | {
      type: 'newCard.open'
      deckId?: string | undefined
      topicIds?: string[] | undefined
      front?: string | undefined
      highlightId?: string | undefined
    }
  | { type: 'newDeck.open'; parentId?: string | undefined }
  | { type: 'newTopic.open'; parentId?: string | undefined }
  | { type: 'pendingChanges.open' }
  | { type: 'cardEditor.open'; cardId: string }
  | { type: 'cardEditor.close' }
  | { type: 'editor.preview.set'; mode?: EditorMode | undefined }
  | { type: 'pageFilter.focus' }
  | { type: 'decks.filter.set'; text: string }
  | { type: 'browse.query.set'; query: string }
  | { type: 'browse.filter.add'; term: string }
  | { type: 'browse.filter.remove'; term: string }
  | { type: 'browse.filter.clear' }
  | { type: 'browse.sort.set'; by: BrowseOrder; descending?: boolean | undefined }
  | { type: 'browse.columns.set'; columns: BrowseColumn[] }
  | { type: 'browse.selection.set'; cardIds?: string[] | undefined }
  | { type: 'browse.selection.all' }
  | { type: 'browse.selection.clear' }
  | { type: 'browse.active.set'; cardId?: string | undefined; step?: 1 | -1 | undefined }
  | { type: 'browse.editor.set'; open?: boolean | undefined }
  | { type: 'browse.editor.resize'; width: number }
  | { type: 'browse.editor.maximize'; maximized?: boolean | undefined }
  | { type: 'topics.filter.set'; text: string }
  | { type: 'topics.materialFilter.set'; filter: TopicFilter }
  | { type: 'topics.sort.set'; by: TopicOrder; descending?: boolean | undefined }
  | { type: 'topics.view.set'; view?: TopicView | undefined }
  | { type: 'topicTree.node.set'; topicId: string; open?: boolean | undefined }
  | { type: 'sidePanel.set'; open?: boolean | undefined }
  | { type: 'sidePanel.resize'; width: number }
  | { type: 'sidebar.set'; expanded?: boolean | undefined }
  | { type: 'review.panel.set'; panel: 'material' | 'explain' }
  | { type: 'review.panel.close' }
  | { type: 'profileEditor.open' }
  | { type: 'recoveryKey.replace' }
  | { type: 'presetEditor.open'; presetId: string }
  | { type: 'doc.page.set'; page?: number | undefined; step?: 1 | -1 | undefined }
  | { type: 'doc.zoom.set'; zoom?: number | undefined; step?: 1 | -1 | undefined }
  | { type: 'doc.search.set'; open?: boolean | undefined }
  | { type: 'doc.highlights.set'; open?: boolean | undefined }
  | { type: 'stats.range.set'; range: StatsRange }
  | { type: 'import.open'; importId?: string | undefined }
  | { type: 'export.open' }
  | { type: 'search.open'; query?: string | undefined }
  | { type: 'search.close' }
  | { type: 'search.query.set'; query: string }
  | { type: 'search.filter.set'; filter?: SearchFilter | undefined }
  | { type: 'search.result.open' }
  | { type: 'search.askAi' }
  | { type: 'palette.askAi' }
  | { type: 'palette.open' }
  | { type: 'palette.close' }
  | { type: 'settingPreview.set'; key: string; value: JsonValue }
  | { type: 'settingPreview.clear' }
  | {
      type: 'stats.scope.set'
      deckId?: string | undefined
      topicId?: string | undefined
    }

export const deckSorts = ['due', 'name', 'studied', 'maturity'] as const
export type DeckSort = (typeof deckSorts)[number]

export interface ExportedFile {
  blobId: string
  name: string
  type: string
  size: number
}

export interface ExportService {
  ankiPackage(
    data: Omit<AnkiExport, 'media'>,
    media: readonly { name: string; blobId: string }[],
    name: string,
  ): Promise<ExportedFile>
  text(content: string, name: string, type: string): Promise<ExportedFile>
}

export interface Services {
  ai?: Ai
  chats?: DeviceChats
  answers?: Answers
  agentTools?: (options: {
    chatId?: string
    include?: (id: string, kind: 'query' | 'proposed' | 'direct') => boolean
    proposalId?: string
    task?: string
    core?: readonly string[]
  }) => AgentTools & { proposalId(): string | null }
  ui?: UiService
  auth?: AuthService
  account?: AccountService
  exports?: ExportService
  blobs?: BlobService
  documents?: DocumentService
  sync?: SyncService
  anki?: AnkiService
  libraryFiles?: LibraryFileService
  languages?: () => readonly string[]
}

export interface LibraryFileService {
  write(options: { media: boolean; name: string }): Promise<ExportedFile>
  /**
   * The file is untrusted: `keepFiles` stores its files (each must hash to its name) once the
   * caller has checked the rows.
   */
  open(blobId: string): Promise<{ rows: SyncRow[]; keepFiles(): Promise<void> }>
  versions(): Promise<LibraryVersion[]>
  openVersion(versionId: string): Promise<{ rows: SyncRow[] }>
}

export type ReplaceReason = 'download' | 'file' | 'version'

export interface LibraryVersion {
  id: string
  at: number
  /** Null on copies kept before reasons were recorded. */
  reason: ReplaceReason | null
}

export interface BlobContext {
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
  dryRun(proposal: ProposalRow): Promise<DraftItem[]>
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
   * after refuses the call.
   */
  checkProposal?(
    params: ParamsOut<S>,
    result: NoInfer<R> | undefined,
    read: ReadTables,
  ): Promise<readonly { code: string; message: string; subject?: string }[]>
  /**
   * The params the proposal stores in place of the call's, made exact in its dry run (a search
   * becomes the cards it finds now). Never writes.
   */
  freeze?(
    params: ParamsOut<S>,
    ctx: CommandContext,
  ): Promise<{ params: ParamsIn<S>; summary?: string }>
  /**
   * The decks, presets and settings a change would leave, read before it runs, so interfaces can
   * count the cards it reschedules.
   */
  reschedules?(
    params: ParamsOut<S>,
    read: ReadTables,
    commands: ReadonlyMap<string, CommandInfo>,
  ): Promise<SchedulingChange>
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
  forAi?(result: R): unknown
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
