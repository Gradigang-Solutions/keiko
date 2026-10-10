import type { KeikoEvent, StoredEvent } from './events/catalog.ts'
import type { JsonValue } from './json.ts'
import type { ReadTables, TableName } from './projections/tables.ts'

/**
 * One atomic unit of change. Commands write only by appending events; the store validates each
 * event and runs the projections in the same transaction, so tables and the log never disagree.
 * Reads inside a transaction see its own uncommitted changes.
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
 */
export const OUTBOX_FORMAT = 2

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
  /** Called after every commit that appended events. Returns an unsubscribe function. */
  subscribe(listener: (change: StoreChange) => void): () => void
}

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

/**
 * The store of a device that syncs (web, mobile): adds the sync outbox, small metadata, atomic
 * rebuilds and backups. The server's store doesn't need these.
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
   * contents, and reruns the projections from scratch. With `backup`, the current contents are
   * saved as that backup in the same step. Runs between transactions, so nothing commits
   * between the read and the write; on failure nothing changes. Notifies subscribers.
   */
  rebuild(
    build: (current: DeviceContents) => DeviceContents | Promise<DeviceContents>,
    options?: {
      backup?: BackupInfo
      /**
       * A store whose event log is exactly the new `events` (the sync rebase's scratch store):
       * its tables are taken over instead of rerunning every projection.
       */
      projected?: Store
    },
  ): Promise<void>
  /**
   * The server accepted these pushed events: they get their `seq` in the log (matched by event
   * id), the outbox entries of `runIds` (matched by their `runId` field) are removed, and `meta`
   * values are set, atomically. Tables don't change, so nothing is reprojected.
   */
  acceptPushed(
    accepted: readonly KeikoEvent[],
    options: { runIds: readonly string[]; meta?: Readonly<Record<string, JsonValue>> },
  ): Promise<void>
  /** Saves the current events and outbox as a backup, atomically. */
  backup(info: BackupInfo): Promise<void>
  backups(): Promise<BackupInfo[]>
  readBackup(id: string): Promise<Pick<DeviceContents, 'events' | 'outbox'> | undefined>
  deleteBackup(id: string): Promise<void>
}
