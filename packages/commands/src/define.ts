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

/**
 * How the AI and MCP may call a command (docs/commands/README.md): `run` it, `propose` it to the
 * user (a change to their data becomes a proposal item), or `never` (only a person may).
 */
export type AiAccess = 'run' | 'propose' | 'never'

/**
 * What a run leaves the device to do once it's done, declared by the command (and by any it runs
 * inside it), so interfaces follow its record (`RunRecord.effects`) rather than lists of ids.
 * - `freesFiles`: it removed things for good: the files nothing refers to any more may go.
 * - `endsImport`: an import ended: its package may go.
 * - `syncAfter`: a sync follows it (a review session's end, a proposal applied or rejected).
 * - `liveSync`: it changed whether live sync's channel opens.
 * - `sync`: a sync's own run: its writes came from the server or went to it.
 * - `undo`, `redo`: it took back a step of the undo history, or made one again.
 */
export const runEffects = [
  'freesFiles',
  'endsImport',
  'syncAfter',
  'liveSync',
  'sync',
  'undo',
  'redo',
] as const
export type RunEffect = (typeof runEffects)[number]

/** How the palette groups commands (`command.list`), each with its own heading. */
export const commandGroups = ['navigate', 'create', 'review', 'app', 'sync', 'settings'] as const
export type CommandGroup = (typeof commandGroups)[number]

/** What a command acting on one item picks first in the palette; the param it takes is `<kind>Id`. */
export type PickerKind = 'deck' | 'topic' | 'preset' | 'noteType'

/** How the palette offers a command (`command.list`); unset fields follow its namespace. */
export interface PaletteInfo {
  /** Its heading; by default its namespace's. */
  readonly group?: CommandGroup
  /**
   * Whether it's listed (when it runs without params and needs no confirmation). `ui.*` commands
   * act on one screen's state: listed only when they say so.
   */
  readonly listed?: boolean
  /** It acts on one item, picked first. */
  readonly picks?: PickerKind
  /** Only with an account (its dialogs are the account's). */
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

/** How a long run reports its progress, and learns it's cancelled. */
export interface LongRun {
  progress(progress: Progress): void
  readonly signal: Signal
}

/**
 * The library as a command sees it: reads see the run's own writes. Only a writing command
 * (`writes`) may write; the derived tables follow at commit.
 */
export type CommandStore = Omit<Transaction, 'changes'>

/** A step of the undo history: the run it takes back, what it touched, and when. */
export interface HistoryStep {
  runId: string
  commandId: string
  /** This device's wall-clock time when the run was made. */
  at: number
  /** The interface it was made in, when it said (`review:<sessionId>`). */
  scope?: string
  /** What it changed, when it's one deck, note type, preset, topic, material or note: its name. */
  subject?: string
  /** The rows it changed, by table. */
  rows: { table: TableName; count: number }[]
}

/**
 * What an undo did: took the step back; left it, being older than `RECENT_STEP_MS` and not named
 * (`old`: the interface offers it); or dropped it, its rows changed since (`changed`).
 */
export type UndoOutcome =
  | { status: 'undone' | 'changed'; runId: string; commandId: string }
  | { status: 'old'; runId: string; commandId: string; at: number }

export interface UndoHistory {
  canUndo(): boolean
  canRedo(): boolean
  /**
   * Undoes the last undoable run, or says why it didn't (`UndoOutcome`); null when there's
   * nothing to undo. `run`: the calling command's progress and signal, for an undo that
   * recalculates schedules. `scope`: only when that run was made in that interface
   * (`ExecuteOptions.undoScope`). `runId`: only when it's that run, however old.
   */
  undo(
    run?: LongRun,
    options?: { scope?: string | undefined; runId?: string | undefined },
  ): Promise<UndoOutcome | null>
  redo(
    run?: LongRun,
  ): Promise<{ status: 'redone' | 'changed'; runId: string; commandId: string } | null>
  /** The steps to undo and to redo, the next one first in each. */
  steps(): { undo: HistoryStep[]; redo: HistoryStep[] }
  /**
   * Empties the history. From a command, once its run commits: a run that removed rows for good,
   * which undoing an earlier run must not bring back.
   */
  clear(): void
}

/** Where a shortcut applies. `global` works everywhere; the others only on that screen or form. */
export type KeysScope =
  'global' | 'home' | 'review' | 'browse' | 'cardEditor' | 'cardForm' | 'documentViewer' | 'askAi'

/** A setting's command: which setting, where it's shown, and how its number reads. */
export interface SettingInfo {
  readonly key: string
  readonly section: string
  /** `percent`: a fraction shown and typed as a percentage (retention). */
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
  /** Params schema, for commands that check another command's params (proposals). */
  readonly schema?: z.ZodType | undefined
  /** The blobs a call refers to (see `CommandDefinition.blobs`), for proposals to check. */
  blobs?(params: unknown, read: BlobContext): readonly string[] | Promise<readonly string[]>
  /** What a call would leave schedules computed from (`CommandDefinition.reschedules`). */
  reschedules?(
    params: unknown,
    read: ReadTables,
    commands: ReadonlyMap<string, CommandInfo>,
  ): Promise<SchedulingChange>
}

/** Everything a command may use. Nothing else: no wall clock, no randomness, no UI. */
export interface CommandContext {
  /** The library: its reads, and a writing command's writes, in the run's transaction. */
  readonly store: CommandStore
  readonly settings: SettingsReader
  /** Fixed for the whole run: one HLC timestamp and one time zone per command run. */
  readonly clock: {
    now(): number
    readonly hlc: string
    readonly timeZone: string
    /**
     * 0, 1, 2… for the run (nested runs included): orders what one run creates (the cards of a
     * note, an import's reviews), as its HLC is shared.
     */
    order(): number
  }
  /** Ids for what the command creates. */
  readonly ids: IdGenerator
  readonly actor: Actor
  /**
   * Whether what this run writes was drafted by the AI or MCP: it applies one of their proposals,
   * or previews a change they propose. Material and summaries they wrote are marked so.
   */
  readonly drafting: boolean
  /** Runs another command in the same transaction and undo step. */
  execute(id: string, params?: unknown, options?: { proposalId?: string }): Promise<unknown>
  progress(progress: Progress): void
  readonly signal: Signal
  readonly history: UndoHistory
  readonly commands: ReadonlyMap<string, CommandInfo>
  readonly services: Services
}

/** Content-addressed file storage (documents, images, imports). Blobs upload before the events that use them. */
export interface BlobService {
  has(blobId: string): Promise<boolean>
  /**
   * A blob's bytes: this device's copy, fetched from the account's files when it has none;
   * null when it can't be had.
   */
  bytes?(blobId: string): Promise<Uint8Array | null>
}

/** Text of an uploaded document, page by page (PDF extraction). */
export interface DocumentService {
  pages(blobId: string): Promise<string[]>
}

/** The sync engine (`packages/data`), as the `sync.*` commands and queries use it. */
export interface SyncService {
  /**
   * Pulls what the server has since the last sync, then pushes this device's changes.
   * `replaced`: the server's library was replaced (an upload from another device, a restore)
   * while this device has changes of its own: Upload or Download decides.
   */
  run(): Promise<{ status: 'synced' | 'replaced'; incoming: number; pushed: number }>
  /** This device's library becomes the server's; the one it had is kept here, an earlier version. */
  download(): Promise<{ backupId: string }>
  /**
   * The server's library becomes this device's (a new generation: other devices download it);
   * the server keeps the one it had as a backup.
   */
  upload(): Promise<{ generation: string }>
  /**
   * The library leaves its account: every row is this device's again, to push wherever it syncs
   * next, as a library that never synced.
   */
  leaveAccount(): Promise<void>
  /**
   * The library becomes `rows` (an imported library file), the current one backed up on this
   * device; with `remote`, it's then uploaded, replacing the server's. It changes nothing when
   * the library is already that one (`replaced` false); a library that has synced with an
   * account can only be replaced with `remote`.
   */
  replaceLibrary(
    rows: readonly SyncRow[],
    options: {
      remote: boolean
      /** What replaces the library: the earlier version kept of it says so. */
      reason?: ReplaceReason
      progress?: (progress: Progress) => void
      signal?: Signal
      /** Stores the file's files, once the checks that need none have passed. */
      keepFiles?: () => Promise<void>
    },
  ): Promise<{ replaced: boolean; rows: number; backupId?: string }>
  status(): Promise<{
    /**
     * `replaced`: see `run`. `blocked`: the server holds a library this app can't read (update
     * Keiko); `reason` says so.
     */
    state: 'idle' | 'syncing' | 'replaced' | 'blocked'
    reason?: string
    generation: string | null
    pending: number
    lastSyncedAt: number | null
    /** How far a sync in progress is: rows merged, files then rows uploaded; null when none runs. */
    progress?: { step: SyncStepName; done: number; total: number | null } | null
  }>
}

type SyncStepName = 'download' | 'prepare' | 'media' | 'upload'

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
 * says what to do ("Sign in again…"), with `reason` `freshSignIn` when the action needs a sign-in
 * from the last few minutes.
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
  /**
   * The apps connected to the account (MCP clients the user allowed), newest first, and the
   * address an app connects to (the server's MCP endpoint).
   */
  listConnections(): Promise<{
    endpoint: string
    connections: { clientId: string; name: string; connectedAt: number }[]
  }>
  /** Disconnects an app: it must be allowed again; disconnecting it again changes nothing. */
  removeConnection(clientId: string): Promise<void>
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

/** A screen of the app, as plain data: each app maps it to its own navigation (URLs on web). */
export type Route =
  | { screen: 'home' }
  | { screen: 'decks' }
  | { screen: 'deck'; deckId: string }
  /** `deckId`: only the topics of that deck's cards. */
  | { screen: 'topics'; deckId?: string }
  | { screen: 'topic'; topicId: string }
  | { screen: 'material'; materialId: string }
  | { screen: 'browse'; query?: string }
  | { screen: 'stats' }
  | { screen: 'settings'; section?: SettingsSection }
  /** A note type's page in Settings → Note types (08i): its card templates, fields and colours. */
  | { screen: 'noteType'; noteTypeId: string }
  /** At phone width, the screens the tab bar has no room for, and the account (01 M03). */
  | { screen: 'more' }
  /** Ask AI (09): a chat, or a new one without `chatId`. */
  | { screen: 'ai'; chatId?: string }

/** The interface `nav.*` and `ui.*` act on: what's on screen, never stored data. */
export interface UiService {
  /** Shows a screen, after the current one in the history. */
  navigate(route: Route): void
  /** Whether there's a screen to go back to. */
  canGoBack(): boolean
  /** Shows the previous screen. */
  back(): void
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
  'noteTypes',
  'shortcuts',
  'sync',
  'connectedApps',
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
  'position',
  'lapses',
  'deck',
  'interval',
] as const
export type BrowseColumn = (typeof browseColumns)[number]

/** How Browse orders cards (`card.search`'s orders). */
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
  /** The proposals waiting for the user, to review and apply or reject. */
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
  /** The chats on this device, synced through the chat store (architecture/ai.md §7). */
  chats?: DeviceChats
  /** The answers being written here (set by `createDevice`). */
  answers?: Answers
  /** The library as an answer's tools, through this device's bus (set by `createDevice`). */
  agentTools?: (options: {
    chatId?: string
    include?: (id: string, kind: 'query' | 'proposed' | 'direct') => boolean
    /** A pending proposal the answer's changes go into (a deck drafted over several answers). */
    proposalId?: string
    /** The chat's task, kept on the proposals the answer makes (`source.task`). */
    task?: string
    /** The tools loaded from the start; the others are found when needed. */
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
  /**
   * The device's preferred languages, most preferred first (`navigator.languages`): the interface
   * language when it follows the system, which the AI answers a screen's request in.
   */
  languages?: () => readonly string[]
}

/** Library files (`.keiko`, storage.md §7), on this device. */
export interface LibraryFileService {
  /**
   * A library file of the library, kept on this device as an export is: its synced rows, and
   * with `media` the files they refer to (those this device holds).
   */
  write(options: { media: boolean; name: string }): Promise<ExportedFile>
  /**
   * A library file the user picked (`blobId`), untrusted, opened: its synced rows, and
   * `keepFiles`, which stores its files on this device (each must hash to its name) once the
   * caller has checked the rows. Nothing is stored before.
   */
  open(blobId: string): Promise<{ rows: SyncRow[]; keepFiles(): Promise<void> }>
  /** The earlier versions this device kept of the library (`LibraryVersion`), newest first. */
  versions(): Promise<LibraryVersion[]>
  /** An earlier version's synced rows. */
  openVersion(versionId: string): Promise<{ rows: SyncRow[] }>
}

/**
 * Why the library was replaced, which an earlier version of it says: a download from the server
 * (Download, or another device's library coming down), a library file, a restored version.
 */
export type ReplaceReason = 'download' | 'file' | 'version'

/** A copy of the library this device kept before it was replaced: when, and what replaced it. */
export interface LibraryVersion {
  id: string
  /** When it was kept, ms. */
  at: number
  /** Null for a copy kept before reasons were recorded. */
  reason: ReplaceReason | null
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
 * user, shortcut or adapter starting a command); commands run through `ctx.execute` skip it.
 */
export interface AvailabilityContext {
  readonly store: ReadTables
  readonly now: number
  readonly timeZone: string
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly history: UndoHistory
}

/** What kind of change a proposal's item is, as its review words it. */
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

/** How a proposal's review describes a command's change (`CommandDefinition.impact`). */
export interface ImpactDescription {
  readonly kind: ImpactKind
  /** The table of the row it creates (a deck, a topic, a note), when it creates one. */
  readonly creates?: TableName
}

/** How many cards a change recalculates the schedules of, and in how many decks. */
export interface RescheduleReach {
  cards: number
  decks: number
}

/** One item of a proposal, as a dry run of the proposal's items in order finds it now. */
export interface DraftItem {
  itemId: string
  /** The rows it would write. */
  changes: PreviewChange[]
  /** Why it doesn't apply as things stand (a change it builds on left out, its card gone). */
  error: string | null
  /** What it recalculates, from its command's `reschedules`; null for one that never does. */
  rescheduled: RescheduleReach | null
}

export interface QueryContext {
  readonly services: Services
  readonly store: ReadTables
  readonly settings: SettingsReader
  readonly actor: Actor
  readonly commands: readonly AnyCommand[]
  /** Wall-clock time of the query, for "due today"-style reads. */
  readonly now: number
  /** IANA time zone of the device, for study-day boundaries. */
  readonly timeZone: string
  /** This device's undo history, as it is now (`app.history.list`). */
  readonly history: Pick<UndoHistory, 'steps'>
  /**
   * Runs a proposal's included items in order, then those left out, on the library as it is now,
   * and rolls it all back: what each would write. What a pending proposal's review reads.
   */
  dryRun(proposal: ProposalRow): Promise<DraftItem[]>
}

/**
 * What a command's `prepare` gets: committed reads and the services, network ones included, before
 * any transaction is open (data.md §3, decision 2). Nothing it does is undone if the run fails.
 */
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
  /** Whether it changes the library: `execute` then runs in a store transaction. */
  readonly writes: boolean
  /**
   * A writing run is undoable (undo writes back the rows as they were) unless `false`: imports,
   * sync, bookkeeping a person never means to undo.
   */
  readonly undo?: false
  /** Needs the user's explicit confirmation, from any caller; the AI may at most propose it. */
  readonly confirm?: true
  readonly ai: AiAccess
  /** Long-running: reports progress (`ctx.progress`), can be cancelled (`ctx.signal`). */
  readonly long?: true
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
  /** How the palette offers it. */
  readonly palette?: PaletteInfo
  /** The setting it sets (`settings.*.set`). */
  readonly setting?: SettingInfo
  /** What a run leaves the device to do (see `RunEffect`), from its params when they decide. */
  readonly effects?: readonly RunEffect[] | ((params: ParamsOut<S>) => readonly RunEffect[])
  /**
   * A long run whose changes show at once rather than gathered while it goes (a chat's answer:
   * the proposal it makes).
   */
  readonly liveChanges?: true
  isEnabled?(ctx: AvailabilityContext): boolean | Promise<boolean>
  /** Blobs the params refer to. The bus checks they're uploaded before a top-level call runs. */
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
   * (the bus makes those services throw there). Its result, plain data, goes to `execute`. A
   * command with one can't be nested, previewed or proposed.
   */
  prepare?(params: ParamsOut<S>, ctx: PrepareContext): Promise<P>
  /**
   * A P command's check of what an AI or MCP proposes, read in the proposal's dry run (earlier
   * items included): before it runs (`result` undefined) and after. Every problem it finds, by
   * kind (`code`) and what it's about (`subject`, when it can be there more than once); one found
   * after that wasn't there before refuses the call with its message.
   */
  checkProposal?(
    params: ParamsOut<S>,
    result: NoInfer<R> | undefined,
    read: ReadTables,
  ): Promise<readonly { code: string; message: string; subject?: string }[]>
  /**
   * A proposed call made exact in its dry run (the proposal's earlier items applied): the params
   * the proposal stores and runs in place of the call's, so the user accepts exactly what applying
   * does (a search query becomes the cards it finds now). `summary` tells the caller what it
   * found. Never changes the library.
   */
  freeze?(
    params: ParamsOut<S>,
    ctx: CommandContext,
  ): Promise<{ params: ParamsIn<S>; summary?: string }>
  /**
   * For a change that can recalculate schedules: the decks, presets and global settings it
   * would leave, read from committed data before it runs (or a dry run's, as the changes before
   * it in a proposal leave them). `review.reschedule.count` and a proposal's review count the
   * cards whose decks' schedulers that changes, so an interface can say what a change costs.
   * `commands`: the others, for one that runs them (`proposal.apply`).
   */
  reschedules?(
    params: ParamsOut<S>,
    read: ReadTables,
    commands: ReadonlyMap<string, CommandInfo>,
  ): Promise<SchedulingChange>
  /** Current value for the palette (settings). */
  value?(ctx: QueryContext): Promise<JsonValue>
  /**
   * How a proposal's review describes this change (`proposal.impact.get`): its kind, and the
   * kind of row it creates, if it creates one. A command without it reads as a change, with
   * the rows it writes counted.
   */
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
  /** Whether the AI and MCP may read it. */
  readonly ai: 'run' | 'never'
  /** What it reads outside the library: the device's chats, or its undo history. */
  readonly sources?: readonly ('chats' | 'history')[]
  /**
   * The material a result is (`topic.material.get`), for an answer that read it to name it among
   * its sources.
   */
  cites?(result: R): { materialId: string; title: string } | undefined
  run(params: ParamsOut<S>, ctx: QueryContext): Promise<R>
  /**
   * What the AI reads of its result: only what it acts on, text as plain text (`ai/views.ts`).
   * The screens keep the whole result; without one, the AI reads it cleaned up (`compactForAi`).
   */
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
