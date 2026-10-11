import type { KeikoEvent, StoredEvent } from './events/catalog.ts'
import type { JsonValue } from './json.ts'
import type { RebuildProgress } from './projections/define.ts'
import type { ReadTables, Row, TableName } from './projections/tables.ts'

/**
 * One atomic unit of change. Commands write only by appending events; the store validates each
 * event and runs the projections in the same transaction, so tables and the log never disagree.
 * Reads inside a transaction see its own uncommitted changes.
 *
 * The callback may await anything (the device's other store, a service): backends buffer the
 * writes and commit them in one step when it resolves. (IndexedDB closes a transaction at the
 * first await of something else, so a Dexie backend can't keep one open across the callback.)
 */
export interface Transaction extends ReadTables {
  /**
   * Appends an event. An older version (from the server or the stored log) is stored as written
   * and projected through the upcasters: history is never rewritten (data.md §5).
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
 * mobile, Postgres on the server): the event log and the tables built from it. Transactions run
 * one at a time; don't start one from inside another (nested commands share their parent's).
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
   * that read other tables, as they may read its own. Readers keep seeing the old tables until
   * it's done. `onProgress` reports the step in progress.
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

/**
 * Cross-context rule: a backend's transactions are serialized within one JavaScript context. Two
 * contexts on one database (browser tabs) must also be serialized, with a lock around every
 * transaction (Web Locks) or a single leader context; otherwise both read, then commit on top of
 * each other.
 */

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

/** What a rebase commits (see `DeviceStore.rebase`). */
export interface RebaseContents {
  /** Server events to add after the confirmed log (or, with `fromScratch`, to replace it). */
  remote: readonly StoredEvent[]
  /** The server history was replaced (new epoch): `remote` is the whole confirmed log. */
  fromScratch: boolean
  /** The pending events that remain, replacing the current ones (replayed on the new state). */
  local: readonly StoredEvent[]
  outbox: readonly JsonValue[]
  meta: Readonly<Record<string, JsonValue>>
}

/**
 * The store of a device that syncs (web, mobile): adds the sync outbox, small metadata, rebases,
 * rebuilds and backups. The server's store doesn't need these.
 *
 * The log is the confirmed events (with a `seq`, in server order) followed by the pending ones.
 * Besides the tables, the store keeps the **base tables**: the projection of the confirmed events
 * alone, the server state a rebase starts from. Every operation keeps them in step.
 *
 * Everything an operation relies on is in what the store persists (log, tables, base tables,
 * outbox, meta, backups): a store opened again on the same storage, after a restart, behaves
 * exactly the same. Nothing may be kept only in memory.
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
  meta(key: string): Promise<JsonValue | undefined>
  /** Sets (or, with `undefined`, removes) a named value. */
  setMeta(key: string, value: JsonValue | undefined): Promise<void>
  /**
   * Atomically replaces events, outbox and meta with what `build` returns from the current
   * contents, and reruns the projections from scratch (tables and base tables). For rare,
   * whole-history operations (a force push); syncs use `rebase`. With `backup`, the current
   * contents are saved as that backup in the same step. Runs between transactions, so nothing
   * commits between the read and the write; on failure nothing changes. Notifies subscribers.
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
   * store until it's passed to `rebase`. It's a device store so the bus can replay on it; its
   * outbox and meta go unused.
   */
  scratch(options?: { empty?: boolean }): DeviceStore
  /**
   * A sync rebase, as a delta: atomically appends `remote` to the confirmed log and projects it
   * onto the base tables (or rebuilds them from `remote` alone, `fromScratch`), replaces the
   * pending events with `local`, sets outbox and meta, and rewrites only the table rows that
   * differ: those the old pending events had changed (back to the new base; found by projecting
   * those events onto the base again, so nothing has to be tracked) and those `scratch` wrote.
   * A database backend reads the pending events directly (an index on "not confirmed yet", with a
   * placeholder where `seq` is null, or a separate table), never by scanning the whole log. `scratch` comes from `scratch()` and holds remote + local on top of the base; the
   * cost is what changed, not the whole state. `build` reads the current outbox and meta between
   * transactions, and may throw to cancel. With `backup`, the current contents are saved in the
   * same step.
   */
  rebase(
    build: (current: Pick<DeviceContents, 'outbox' | 'meta'>) => RebaseContents,
    options: { scratch: Store; backup?: BackupInfo },
  ): Promise<void>
  /**
   * The server accepted these pushed events: they get their `seq` in the log (matched by event
   * id) and are projected onto the base tables, the outbox entries of `runIds` (matched by their
   * `runId` field) are removed, and `meta` values are set, atomically. The tables don't change.
   * `runIds` must be the oldest pending runs, in order, and `accepted` exactly their events (as
   * the server stores them): anything else throws, changing nothing.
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
