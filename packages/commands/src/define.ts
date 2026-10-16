import type { Ai } from '@keiko/ai'
import type { AnkiExport, AnkiPackage } from '@keiko/anki'
import type {
  Actor,
  EventData,
  EventType,
  KeyedIds,
  JsonValue,
  KeikoEvent,
  ReadTables,
  SchedulingChange,
  StoredEvent,
} from '@keiko/core'
import type { ReplaceNote } from '@keiko/data'
import type { z } from 'zod'
import type { SettingsReader } from './settings/read.ts'

/**
 * Command flags (docs/commands/README.md): S synced, L local, R remote (calls the server, writes
 * nothing on the device), U undo, D destructive, P proposal when called by AI/MCP, H hidden from
 * AI/MCP, A async.
 */
export type Flag = 'S' | 'L' | 'R' | 'U' | 'D' | 'P' | 'H' | 'A'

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

/** How a long run reports its progress, and learns it's cancelled. */
export interface LongRun {
  progress(progress: Progress): void
  readonly signal: Signal
}

/** The store as a command sees it: reads see the run's own changes; writes are events. */
export interface CommandStore extends ReadTables {
  emit<T extends EventType>(type: T, entityId: string, data: EventData<T>): Promise<void>
}

export interface UndoHistory {
  canUndo(): boolean
  canRedo(): boolean
  /**
   * Undoes the last undoable run. Returns its run id, or null when there is nothing to undo.
   * `run`: the calling command's progress and signal, for an undo that recalculates schedules.
   */
  undo(run?: LongRun): Promise<string | null>
  redo(run?: LongRun): Promise<string | null>
}

/** Where a shortcut applies. `global` works everywhere; the others only on that screen or form. */
export type KeysScope =
  'global' | 'home' | 'review' | 'browse' | 'cardEditor' | 'cardForm' | 'documentViewer'

export interface CommandInfo {
  readonly id: string
  readonly title: string
  readonly flags: readonly Flag[]
  readonly keys?: string
  readonly keysScope?: KeysScope
  /** Params schema, for commands that check another command's params (proposals). */
  readonly schema?: z.ZodType | undefined
  /** The blobs a call refers to (see `CommandDefinition.blobs`), for proposals to check. */
  blobs?(params: unknown, read: BlobContext): readonly string[] | Promise<readonly string[]>
}

/** Everything a command may use. Nothing else: no wall clock, no randomness, no UI. */
export interface CommandContext {
  /** The synced store for S commands, the device-local store for L commands. */
  readonly store: CommandStore
  /** Reads of synced data (this run's transaction when the command writes there). */
  readonly synced: ReadTables
  /** Reads of device-local data (this run's transaction when the command writes there). */
  readonly local: ReadTables
  readonly settings: SettingsReader
  /** Fixed for the whole run: one HLC timestamp and one time zone per command run. */
  readonly clock: {
    now(): number
    readonly hlc: string
    readonly timeZone: string
    /**
     * 0, 1, 2… for the run (nested runs included): orders what one run creates, as its HLC is
     * shared. A replay asks in the same order, so it gets the same numbers.
     */
    order(): number
  }
  /** Ids for what the command creates, each asked for by a key unique within the run. */
  readonly ids: KeyedIds
  readonly actor: Actor
  /**
   * Runs another command in the same transaction and undo step. `idScope` is a stable key for
   * the nested run's ids (e.g. the topic path it creates), so a replay that skips one doesn't
   * shift others. Without it, the nested command can't create anything.
   */
  execute(
    id: string,
    params?: unknown,
    options?: { proposalId?: string; idScope?: string },
  ): Promise<unknown>
  progress(progress: Progress): void
  readonly signal: Signal
  readonly history: UndoHistory
  readonly commands: ReadonlyMap<string, CommandInfo>
  readonly services: Services
}

/** Content-addressed file storage (documents, images, imports). Blobs upload before the events that use them. */
export interface BlobService {
  has(blobId: string): Promise<boolean>
}

/** Text of an uploaded document, page by page (PDF extraction). */
export interface DocumentService {
  pages(blobId: string): Promise<string[]>
}

/** The sync engine (`packages/data`), as the `sync.*` commands and queries use it. */
export interface SyncService {
  run(): Promise<{
    status: 'synced' | 'conflicts' | 'awaitingReview'
    incoming: number
    reapplied: number
  }>
  applyIncoming(): Promise<{ incoming: number; reapplied: number; conflicts: number }>
  resolve(conflictId: string, keep: 'mine' | 'theirs'): Promise<{ alsoDropped: string[] }>
  resolveAll(keep: 'mine' | 'theirs'): Promise<void>
  discardLocal(): Promise<{ discarded: number; backupId: string }>
  overwriteRemote(): Promise<{ epochId: string; backupId: string }>
  /**
   * The library becomes `events` (an imported library file), the current one backed up on this
   * device; with `remote`, the server's is replaced too, as a new epoch (storage.md §11). It
   * changes nothing when the library is already that one (`replaced` false); a library that has
   * synced with an account can only be replaced with `remote`.
   */
  replaceLibrary(
    events: readonly StoredEvent[],
    options: {
      remote: boolean
      progress?: (progress: Progress) => void
      signal?: Signal
      /** Stores the file's files, once the checks that need none have passed. */
      keepFiles?: () => Promise<void>
    },
  ): Promise<{ replaced: boolean; events: number; backupId?: string; epochId?: string }>
  status(): Promise<{
    /** `blocked`: stored sync data this app can't read; `reason` says what to do. */
    state: string
    reason?: string
    epoch: string | null
    base: number
    head: number | null
    pending: number
    lastSyncedAt: number | null
    /**
     * How far a sync in progress is (step, changes done of total, and the steps it goes
     * through); null when none runs.
     */
    progress?: {
      step: SyncStepName
      done: number
      total: number | null
      steps: SyncStepName[]
    } | null
  }>
  incoming(syncId?: string): unknown
  conflicts(): unknown[]
}

type SyncStepName = 'download' | 'apply' | 'reapply' | 'save' | 'upload'

/**
 * Anki packages for the import (`packages/anki` on the platform's zip and SQLite). An import's
 * steps each open the uploaded package; the service keeps it open between them.
 */
export interface AnkiService {
  open(blobId: string): Promise<AnkiPackage>
  /**
   * Stores media files, together where the platform can (one write for a batch); their blob ids,
   * in order. Content-addressed: the same bytes always get the same blob id.
   */
  storeMedia(files: readonly Uint8Array[]): Promise<string[]>
  /** The import is done with the package: it can be closed. */
  release(blobId: string): Promise<void>
}

/**
 * The signed-in account on the server (server.md §3). Refusals are `AccountError`s, whose message
 * says what to do ("Sign in again…").
 */
export interface AccountService {
  /** Deletes the account and everything it holds; needs a fresh sign-in. */
  deleteAccount(): Promise<void>
  /** Signs a device out for good; removing it again changes nothing. */
  removeDevice(deviceId: string): Promise<void>
  /** The account's devices, newest first. */
  listDevices(): Promise<
    { deviceId: string; name: string; platform: string; lastSyncAt: number | null }[]
  >
  /** Makes the signed-in session this device (or renames it); registering again changes nothing. */
  registerDevice(device: { deviceId: string; name: string; platform: string }): Promise<void>
  /** Renames the account or changes its picture (a URL; null removes it). */
  updateProfile(profile: { name?: string; image?: string | null }): Promise<void>
  /**
   * Uploads the picture file `hash` from this device; the address the account's picture is then
   * (public, absolute: the account switcher, other devices and apps show it without a session).
   */
  pictureUrl(userId: string, hash: string): Promise<string>
}

/** An account as the device keeps it (`account.signIn`). */
export interface SignedInAccount {
  userId: string
  name: string
  email: string | null
  image: string | null
}

/**
 * The session on the server (server.md §3.3). Signing in is the interface's ceremony (a
 * provider's page, the passkey dialog), never a command's: it can wait on the user for minutes.
 */
export interface AuthService {
  /**
   * Ends an account's session in this browser, on the server. The browser may hold several
   * accounts' sessions (server.md §3.4); the others stay.
   */
  signOut(userId: string): Promise<void>
}

/** Library backups on the server (server.md §7.1). Refusals are `BackupError`s. */
/** A backup on the server: `manual` (Back up now) or `replaced` (history a force push or restore replaced). */
export interface BackupInfo {
  id: string
  kind: string
  /** When it was made, ms. */
  createdAt: number
  /** What replaced the history a `replaced` backup holds; null otherwise. */
  note: ReplaceNote | null
}

export interface BackupService {
  /** The user's backups, newest first. */
  list(): Promise<BackupInfo[]>
  /** Backs up the library as the server has it; its id (one there already, at the same point). */
  create(): Promise<{ backupId: string }>
  /**
   * Starts a new epoch from a backup; the history it replaces stays restorable. `restored`
   * false: the history was at the backup's point already, and nothing changed.
   */
  restore(backupId: string): Promise<{ restored: boolean }>
  /** Deletes a backup; deleting it again changes nothing. */
  delete(backupId: string): Promise<void>
}

/** A screen of the app, as plain data: each app maps it to its own navigation (URLs on web). */
export type Route =
  | { screen: 'home' }
  | { screen: 'decks' }
  | { screen: 'deck'; deckId: string }
  | { screen: 'topics' }
  | { screen: 'topic'; topicId: string }
  | { screen: 'material'; materialId: string }
  | { screen: 'browse'; query?: string }
  | { screen: 'stats' }
  | { screen: 'settings'; section?: SettingsSection }
  /** At phone width, the screens the tab bar has no room for, and the account (01 M03). */
  | { screen: 'more' }

/** The interface `nav.*` and `ui.*` act on: what's on screen, never stored data. */
export interface UiService {
  /** Shows a screen, after the current one in the history. */
  navigate(route: Route): void
  /** Whether there's a screen to go back to. */
  canGoBack(): boolean
  /** Shows the previous screen. */
  back(): void
  /** Opens a surface over the screen: `syncSummary`, what the last sync brought (Y2b). */
  open(surface: 'syncSummary'): void
  /** Remembers how a screen shows its content on this device: `home.deckSort`, Home's decks. */
  setView(name: 'home.deckSort', value: DeckSort): void
  /** Does what a `ui.*` command asks: state the interface keeps (see `UiAction`). */
  act(action: UiAction): void
}

/** The sections of Settings (08) built so far: each a page of its own. */
export const settingsSections = [
  'general',
  'review',
  'ai',
  'aiLog',
  'appearance',
  'shortcuts',
  'sync',
  'data',
] as const
export type SettingsSection = (typeof settingsSections)[number]

/** What ⌘K shows: everything, or one kind of result. */
export const searchFilters = ['all', 'cards', 'topics', 'decks'] as const
export type SearchFilter = (typeof searchFilters)[number]

/** Stats' ranges (07): a month, three, the year so far, a year, all time. */
export const statsRanges = ['1m', '3m', 'ytd', '1y', 'all'] as const
export type StatsRange = (typeof statsRanges)[number]

/**
 * The study days a range covers, ending with `today` (`YYYY-MM-DD`): the year so far from its
 * 1 January; null for all time.
 */
export function statsRangeDays(range: StatsRange, today: string): number | null {
  if (range === 'all') return null
  if (range !== 'ytd') return { '1m': 30, '3m': 90, '1y': 365 }[range]
  const start = Date.parse(`${today.slice(0, 4)}-01-01T00:00:00Z`)
  return Math.round((Date.parse(`${today}T00:00:00Z`) - start) / 86_400_000) + 1
}

/** Columns Browse can show. */
export const browseColumns = [
  'front',
  'tags',
  'status',
  'due',
  'lapses',
  'deck',
  'interval',
] as const
export type BrowseColumn = (typeof browseColumns)[number]

/** How Browse orders cards (`card.search`'s orders). */
export const browseOrders = ['created', 'due', 'front', 'deck', 'interval', 'lapses'] as const
export type BrowseOrder = (typeof browseOrders)[number]

/** Which topics Topics shows: all, those with material, those without. */
export const topicFilters = ['all', 'with', 'without'] as const
export type TopicFilter = (typeof topicFilters)[number]

/** How topics are ordered (`topic.list`'s orders). */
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

/** Topics as a grid of cards or a table. */
export const topicViews = ['grid', 'list'] as const
export type TopicView = (typeof topicViews)[number]

/** How a Markdown field shows: its source, source and preview, or the preview alone. */
export const editorModes = ['write', 'split', 'preview'] as const
export type EditorMode = (typeof editorModes)[number]

/**
 * What a `ui.*` command asks the interface to do. The interface holds the state they act on
 * (the selection, the query on show), so a command only says what was asked; with no value, a
 * toggle or a step acts on what the screen shows (Space selects the card in the editor).
 */
export type UiAction =
  | {
      type: 'newCard.open'
      deckId?: string | undefined
      topicIds?: string[] | undefined
      /** The first field's text (a document's selection), and the highlight the note comes from. */
      front?: string | undefined
      highlightId?: string | undefined
    }
  | { type: 'newDeck.open'; parentId?: string | undefined }
  | { type: 'newTopic.open'; parentId?: string | undefined }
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
  | { type: 'review.panel.set'; panel: 'material' }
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
  | { type: 'search.open'; query?: string | undefined }
  | { type: 'search.close' }
  | { type: 'search.query.set'; query: string }
  | { type: 'search.filter.set'; filter?: SearchFilter | undefined }
  | { type: 'search.result.open' }
  | { type: 'palette.open' }
  | { type: 'palette.close' }
  | { type: 'settingPreview.set'; key: string; value: JsonValue }
  | { type: 'settingPreview.clear' }
  | {
      type: 'stats.scope.set'
      deckId?: string | undefined
      topicId?: string | undefined
    }

/** How Home lists decks: most due first, by name, most recently studied, most mature. */
export const deckSorts = ['due', 'name', 'studied', 'maturity'] as const
export type DeckSort = (typeof deckSorts)[number]

/** External services. Tests pass in-memory fakes; packages add more (AI) as they arrive. */
/** A file an export made, kept on this device for the interface to hand over. */
export interface ExportedFile {
  blobId: string
  name: string
  type: string
  size: number
}

/** Writes exports on this device (the platform's SQLite, its files). */
export interface ExportService {
  /** An Anki package of `data`, with `media` read from this device's files by their ids. */
  ankiPackage(
    data: Omit<AnkiExport, 'media'>,
    media: readonly { name: string; blobId: string }[],
    name: string,
  ): Promise<ExportedFile>
  /** A text file (CSV). */
  text(content: string, name: string, type: string): Promise<ExportedFile>
}

export interface Services {
  /** The AI on this device: its providers, keys and request log (architecture/ai.md). */
  ai?: Ai
  ui?: UiService
  auth?: AuthService
  account?: AccountService
  backups?: BackupService
  exports?: ExportService
  blobs?: BlobService
  documents?: DocumentService
  sync?: SyncService
  anki?: AnkiService
  libraryFiles?: LibraryFileService
}

/** Library files (`.keiko`, storage.md §11), on this device. */
export interface LibraryFileService {
  /**
   * A library file of the synced library, kept on this device as an export is: its log and
   * projections, and with `media` the files its log refers to (those this device holds).
   */
  write(options: { media: boolean; name: string }): Promise<ExportedFile>
  /**
   * A library file the user picked (`blobId`), untrusted, opened: its log (its projections are
   * never read), and `keepFiles`, which stores its files on this device (each must hash to its
   * name) once the caller has checked the log. Nothing is stored before.
   */
  open(blobId: string): Promise<{ events: StoredEvent[]; keepFiles(): Promise<void> }>
}

/**
 * What `blobs` may read to find the blobs a call refers to (the items of a proposal): committed
 * synced data and the other commands.
 */
export interface BlobContext {
  readonly store: ReadTables
  readonly commands: ReadonlyMap<string, CommandInfo>
}

/**
 * What `isEnabled` gets: committed reads and the wall clock. It only gates top-level calls (a
 * user, shortcut or adapter starting a command); commands run through `ctx.execute` and sync
 * replays skip it, so it must never decide anything a replay depends on.
 */
export interface AvailabilityContext {
  readonly store: ReadTables
  readonly local: ReadTables
  readonly now: number
  readonly timeZone: string
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly history: UndoHistory
}

export interface QueryContext {
  readonly services: Services
  readonly store: ReadTables
  readonly local: ReadTables
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly commands: readonly AnyCommand[]
  /** Wall-clock time of the query, for "due today"-style reads. */
  readonly now: number
  /** IANA time zone of the device, for study-day boundaries. */
  readonly timeZone: string
}

/**
 * What a command's `prepare` gets: committed reads and the services, network ones included, before
 * any transaction is open (storage.md §14, decision 2). Nothing it does is undone if the run fails.
 */
export interface PrepareContext {
  readonly store: ReadTables
  readonly local: ReadTables
  readonly settings: SettingsReader
  readonly services: Services
  readonly actor: Actor
  progress(progress: Progress): void
  readonly signal: Signal
}

export interface RunEvents {
  /** Events this run appended, in order. Undo usually reverts these. */
  readonly events: readonly KeikoEvent[]
}

export interface CommandDefinition<Id extends string, S extends Schema, R, P = undefined> {
  readonly id: Id
  readonly title: string
  readonly schema: S
  readonly flags: readonly Flag[]
  /** Default shortcut, e.g. `Mod+Shift+Z`. */
  readonly keys?: string
  /** Where the shortcut applies; defaults to `global`. */
  readonly keysScope?: KeysScope
  /** Where the palette shows it, e.g. `Settings › Appearance`. */
  readonly location?: string
  /** Enumerable values for the palette. */
  readonly options?: readonly JsonValue[]
  /** A number value's bounds, for the palette to show while it's typed. */
  readonly range?: { readonly min: number; readonly max: number }
  /** `none`: the command writes nothing itself (e.g. `app.undo`); no transaction is opened. */
  readonly writes?: 'none'
  isEnabled?(ctx: AvailabilityContext): boolean | Promise<boolean>
  /**
   * Blobs the params refer to. The bus checks they're uploaded before a top-level call opens its
   * transaction; replays skip the check, so they never depend on what this device has uploaded.
   */
  blobs?(params: ParamsOut<S>, read: BlobContext): readonly string[] | Promise<readonly string[]>
  /**
   * A create that accepts a caller-chosen id (`deckId`, `noteId`…) and may return an existing
   * item instead must return its id under the same key: proposals redirect later items by
   * comparing the chosen id with the returned one (`returnedIdRedirects`). `prepared`: what
   * `prepare` returned.
   */
  execute(params: ParamsOut<S>, ctx: CommandContext, prepared: P): Promise<R>
  /**
   * The network calls a command needs (a provider, the server), made before the bus opens its
   * transaction: a transaction holds the whole library, so nothing in it may wait on the network
   * (the bus makes those services throw there). Its result, plain data, goes to `execute`, and
   * with a synced command's outbox entry, so a replay never calls it again. A command with one
   * can't be nested, previewed or proposed.
   */
  prepare?(params: ParamsOut<S>, ctx: PrepareContext): Promise<P>
  /**
   * A P command's check of what an AI or MCP proposes, read in the proposal's dry run (earlier
   * items included): before it runs (`result` undefined) and after. Every kind of problem it
   * finds; one found after, of a kind not found before, refuses the call with its message.
   */
  checkProposal?(
    params: ParamsOut<S>,
    result: NoInfer<R> | undefined,
    read: ReadTables,
  ): Promise<readonly { code: string; message: string }[]>
  /**
   * For a change that can recalculate schedules: the decks, presets and global settings it
   * would leave, read from committed data before it runs. `review.reschedule.count` counts the
   * cards whose decks' schedulers that changes, so an interface can say what a change costs.
   */
  reschedules?(params: ParamsOut<S>, read: ReadTables): Promise<SchedulingChange>
  undo?(
    params: ParamsOut<S>,
    result: NoInfer<R>,
    ctx: CommandContext,
    run: RunEvents,
  ): Promise<void>
  /** Current value for the palette (settings). */
  value?(ctx: QueryContext): Promise<JsonValue>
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
  /** Only `H` applies to queries. */
  readonly flags: readonly 'H'[]
  run(params: ParamsOut<S>, ctx: QueryContext): Promise<R>
}

// oxlint-disable-next-line typescript/no-explicit-any -- erased type for the heterogeneous registry
export type AnyQuery = QueryDefinition<string, Schema, any>

export function defineQuery<const Id extends string, S extends Schema = undefined, R = void>(
  definition: Omit<QueryDefinition<Id, S, R>, 'schema' | 'flags'> & {
    schema?: S
    flags?: readonly 'H'[]
  },
): QueryDefinition<Id, S, R> {
  return { flags: [], ...definition, schema: definition.schema as S }
}
