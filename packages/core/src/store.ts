import type { KeikoEvent, StoredEvent } from './events/catalog.ts'
import type { JsonValue } from './json.ts'
import type { ProjectionRun, RebuildProgress } from './projections/define.ts'
import type { ReadTables, Row, TableName } from './projections/tables.ts'

/**
 * One atomic unit of change. Commands write only by appending events; the store validates each
 * event and runs the projections in the same transaction, so tables and the log never disagree.
 * Reads inside a transaction see its own uncommitted changes.
 *
 * The callback may await the device's other store and local services, never the network (a
 * command's network calls go in its `prepare` step, data.md §2): backends buffer the
 * writes and commit them in one step when it resolves. (IndexedDB closes a transaction at the
 * first await of something else, so a Dexie backend can't keep one open across the callback.)
 */
export interface Transaction extends ReadTables {
  /**
   * Appends an event. An older version (from the server or the stored log) is stored as written
   * and projected through the upcasters: history is never rewritten (data.md §5). An event id
   * already in the log, or appended earlier in the transaction, throws (and the transaction rolls
   * back like any other failure).
   */
  append(event: StoredEvent): Promise<void>
  /** Events appended so far in this transaction. */
  readonly appended: readonly KeikoEvent[]
}

/**
 * Version of the outbox entries a device stores. Readers upgrade older entries and refuse newer
 * ones (an older app can't read them); bump it with an upgrade in the sync engine.
 * 2: entries record the run's wall-clock time (`at`).
 * 3: entries may carry `restoreDeleted` (the user kept a change to something deleted remotely).
 */
export const OUTBOX_FORMAT = 3

/** Version of the sync metadata a device stores; same rules as `OUTBOX_FORMAT`. */
export const SYNC_META_FORMAT = 1

/** A device's transaction: it can also queue a pending command for sync. */
export interface DeviceTransaction extends Transaction {
  /**
   * Adds an entry to the outbox, committed (or rolled back) with this transaction's events: the
   * sync engine's pending commands can never disagree with the data they changed.
   */
  enqueue(entry: JsonValue): void
}

export interface TransactionOptions {
  /** Run everything, then roll back. Used by `bus.preview` and to check proposals. */
  dryRun?: boolean
  /** The command run it's for: projections report their progress and honour its signal. */
  run?: ProjectionRun
}

export interface TransactionResult<R> {
  result: R
  events: KeikoEvent[]
}

export interface StoreChange {
  events: readonly KeikoEvent[]
  tables: ReadonlySet<TableName>
  /** True when the store was rebuilt (every table may have changed). */
  reset?: boolean
}

/**
 * The projection store every backend provides (in-memory for tests, Dexie on web, SQLite on
 * mobile, Postgres on the server): the event log and the tables built from it.
 *
 * Rules every backend follows (the contract suite in `@keiko/data/contract` checks them):
 * - Transactions run one at a time: one that reads, then writes, never loses another's update.
 *   Several JavaScript contexts on one database (browser tabs) need a lock around every
 *   transaction (Web Locks) or a single leader context.
 * - Methods that write or wait for the queue (`transaction`, `rebuildProjections`, and on a
 *   device store `rebuild`, `rebase`, `acceptPushed`, `setMeta`, `stage`, `clearStage`,
 *   `backup`, `deleteBackup`, `contents`) can't be called from inside a transaction's callback:
 *   they wait for it, and it for them. Reads can. Nested commands share their parent's transaction.
 * - Strings compare by UTF-16 code units (JavaScript's `<`), in `range` ordering and cursors.
 * - Tables are rebuilt aside and switched in one step (data.md §7): readers see the old tables
 *   until the switch, a failed rebuild changes nothing, and transactions wait for it.
 */
export interface Store extends ReadTables {
  /** Commits if `fn` resolves, rolls back if it throws (or always, with `dryRun`). */
  transaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<TransactionResult<R>>
  /**
   * The event log, in append order, each event at the version it was written in (history is
   * never rewritten; projections see it upcast). Read through `upcastEvent` to interpret one.
   */
  events(): Promise<readonly StoredEvent[]>
  /** The highest HLC timestamp in the log: where a restarted device's clock carries on. */
  lastHlc(): Promise<string | undefined>
  /**
   * Rebuilds the named projections' tables (and base tables), and records their current
   * `version`s. Projections that rebuild from other tables (`Projection.rebuild`) do so; the rest
   * replay the log through themselves alone. Rebuilding a projection also rebuilds those after it
   * that read other tables, as they may read its own. Built aside and switched with the versions
   * in one step: readers keep seeing the old tables until then, and a failure changes nothing.
   * `onProgress` reports the step in progress.
   */
  rebuildProjections(
    names: readonly string[],
    options?: { onProgress?: (progress: RebuildProgress) => void },
  ): Promise<void>
  /**
   * The version each projection's tables were built with, by name. A projection missing from it
   * (added by an app update) was never built.
   */
  projectionVersions(): Promise<Readonly<Record<string, number>>>
  /**
   * Called after every commit that appended events. Returns an unsubscribe function. A listener
   * that throws doesn't affect the commit or the other listeners.
   */
  subscribe(listener: (change: StoreChange) => void): () => void
}

/** Rows of every table, by table (absent: empty). */
export type TableContents = { [T in TableName]?: Row<T>[] }

/** What a device store persists besides its projection tables (which follow from `events`). */
export interface DeviceContents {
  /** The event log, in order. */
  events: readonly StoredEvent[]
  /** Pending entries (the sync outbox), in order. */
  outbox: readonly JsonValue[]
  /** Small named values (sync state). */
  meta: Readonly<Record<string, JsonValue>>
}

export interface BackupInfo {
  id: string
  /** When it was taken, ms. */
  at: number
}

/** What a rebase commits besides the scratch store's events and rows (see `DeviceStore.rebase`). */
export interface RebaseContents {
  /**
   * The server history was replaced (new epoch): the scratch store's server events are the whole
   * confirmed log, and the base tables are built from them alone.
   */
  fromScratch: boolean
  outbox: readonly JsonValue[]
  meta: Readonly<Record<string, JsonValue>>
}

/** A row a scratch store wrote; `row` null where it removed one it read through to. */
export interface ScratchRow {
  table: TableName
  id: string
  row: Row<TableName> | null
}

/**
 * A store for a rebase to replay on (`DeviceStore.scratch`). It's a device store so the bus can
 * replay on it; its outbox, meta and stage go unused.
 */
export interface ScratchStore extends DeviceStore {
  /**
   * What its transactions wrote: the rows (only those, not the ones read through) and the events
   * appended, in order. Server events carry a `seq`; pending ones don't.
   */
  written(): Promise<{ rows: readonly ScratchRow[]; events: readonly StoredEvent[] }>
}

/** Where the stage ends: the last staged event's `seq` and epoch. */
export interface StageEnd {
  seq: number
  epoch: string
}

/**
 * The store of a device that syncs (web, mobile): adds the sync outbox, small metadata, the stage,
 * rebases, rebuilds and backups. The server's store doesn't need these.
 *
 * The log is the confirmed events (with a `seq`, in server order) followed by the pending ones.
 * Besides the tables, the store keeps the **base tables**: the projection of the confirmed events
 * alone, the server state a rebase starts from. Every operation keeps them in step. How a backend
 * stores them is its own choice; they're read only through `base()`.
 *
 * Everything an operation relies on is in what the store persists (log, tables, base tables,
 * outbox, meta, stage, backups): a store opened again on the same storage, after a restart,
 * behaves exactly the same. Nothing may be kept only in memory.
 */
export interface DeviceStore extends Store {
  transaction<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<TransactionResult<R>>
  /** The outbox, in order. */
  outbox(): Promise<readonly JsonValue[]>
  /** Events, outbox and meta read together, consistent with each other (between transactions). */
  contents(): Promise<DeviceContents>
  /**
   * A page of the log, in order: at most `limit` events from position `offset` (0 is the first).
   * A long log is read this way, never in one go.
   */
  log(page: { offset: number; limit: number }): Promise<readonly StoredEvent[]>
  /** How many events the log holds, and the outbox, read together (between transactions). */
  logSize(): Promise<{ events: number; outbox: readonly JsonValue[] }>
  /**
   * The server took the log's first `count` events as a new epoch's whole history (a force
   * push): they get `seq` 1…`count` in `epoch`, the events after them stay pending. The base
   * tables are rebuilt from them, aside; the tables don't change (the same events, in the same
   * order). `build` gives the outbox and meta from the current ones; the stage empties. Runs
   * between transactions, atomically; on failure nothing changes. Notifies subscribers.
   */
  confirmLog(
    count: number,
    epoch: string,
    build: (
      current: Pick<DeviceContents, 'outbox' | 'meta'>,
    ) => Pick<DeviceContents, 'outbox' | 'meta'>,
  ): Promise<void>
  meta(key: string): Promise<JsonValue | undefined>
  /** Sets (or, with `undefined`, removes) a named value. */
  setMeta(key: string, value: JsonValue | undefined): Promise<void>
  /**
   * Atomically replaces events, outbox and meta with what `build` returns from the current
   * contents, reruns the projections from scratch (tables and base tables, built aside) and
   * empties the stage (it belonged to the replaced history). For rare, whole-history operations
   * (a force push); syncs use `rebase`. With `backup`, the current contents are saved as that
   * backup in the same step. Runs between transactions, so nothing commits between the read and
   * the write; on failure nothing changes. Notifies subscribers.
   */
  rebuild(
    build: (current: DeviceContents) => DeviceContents | Promise<DeviceContents>,
    options?: { backup?: BackupInfo },
  ): Promise<void>
  /** The base tables, read-only: what the confirmed events project to. */
  base(): ReadTables
  /**
   * A store for a rebase to replay on: reads fall through to the base tables (or, `empty`, to
   * nothing), and only what its transactions write is held, in memory. Nothing reaches this
   * store until it's passed to `rebase`.
   */
  scratch(options?: { empty?: boolean }): ScratchStore
  /**
   * A scratch store holding the server state after the stage: the base tables (or, `empty`,
   * nothing) with every staged event projected, built aside and read by pages as the backend
   * needs (a whole epoch's history doesn't fit in memory). `written` lists only what its own
   * transactions write and append afterwards; a `rebase` with it takes the whole stage as the
   * server events, before what it appended. The stage mustn't change until then. `onProgress`
   * reports the staged events projected, from 0.
   */
  stagedScratch(options?: {
    empty?: boolean
    onProgress?: (progress: RebuildProgress) => void
  }): Promise<ScratchStore>
  /**
   * A sync rebase, as a delta, committed in one step. From `scratch` (made by this store's
   * `scratch()` or `stagedScratch()`: then the stage's events come first), it takes the events
   * its transactions appended: the server ones (with a `seq`)
   * go after the confirmed log and are projected onto the base tables (or, `fromScratch`, replace
   * the log and base tables, built aside), and the pending ones replace the current pending
   * events. So the pending events committed are exactly those whose effects are in the rows. It
   * sets outbox and meta, drops the staged events it commits (by id), and rewrites only the table
   * rows that differ: those the old pending events had changed (back to the new base; found by
   * projecting those events onto the base again, so nothing has to be tracked) and those
   * `scratch` wrote. The cost is what changed, not the whole state.
   *
   * A database backend reads the pending events directly (an index on "not confirmed yet", with
   * a placeholder where `seq` is null, or a separate table), never by scanning the whole log.
   * `build` reads the current outbox and meta between transactions, and may throw to cancel; on
   * any failure nothing changes. A server event whose id is already confirmed throws. With
   * `backup`, the current pending events and outbox are saved in the same step (the confirmed
   * history is on the server).
   */
  rebase(
    build: (current: Pick<DeviceContents, 'outbox' | 'meta'>) => RebaseContents,
    options: { scratch: ScratchStore; backup?: BackupInfo },
  ): Promise<void>
  /**
   * Adds server events fetched since the base to the stage (sync.md §2): persisted as they
   * arrive, so an interrupted fetch resumes after the last one. Each must carry the `seq` right
   * after the stage's last one (no gaps), in the stage's epoch (an empty stage takes any);
   * otherwise it throws and nothing is staged.
   */
  stage(events: readonly StoredEvent[]): Promise<void>
  /**
   * Staged events in `seq` order, a page at a time: those after `after` (a `seq`), at most
   * `limit` of them. The stage can hold a whole epoch's history: never read it in one go.
   */
  staged(page: { after?: number; limit: number }): Promise<readonly StoredEvent[]>
  /** Where the stage ends, or null when it's empty. */
  stageEnd(): Promise<StageEnd | null>
  /** Empties the stage (its epoch was replaced). */
  clearStage(): Promise<void>
  /**
   * The server accepted these pushed events: they get their `seq` in the log (matched by event
   * id) and are projected onto the base tables, the outbox entries of `runIds` (matched by their
   * `runId` field) are removed, staged copies of them (a reply lost, then fetched) leave the
   * stage, and `meta` values are set, atomically. The tables don't change. `runIds` must be the
   * oldest pending runs, in order, and `accepted` exactly their events (as the server stores
   * them): anything else throws, changing nothing.
   */
  acceptPushed(
    accepted: readonly StoredEvent[],
    options: { runIds: readonly string[]; meta?: Readonly<Record<string, JsonValue>> },
  ): Promise<void>
  /** Saves the current events and outbox as a backup, atomically. */
  backup(info: BackupInfo): Promise<void>
  backups(): Promise<BackupInfo[]>
  readBackup(id: string): Promise<Pick<DeviceContents, 'events' | 'outbox'> | undefined>
  deleteBackup(id: string): Promise<void>
}
