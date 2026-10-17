import type { JsonValue } from './json.ts'
import type {
  DerivedTable,
  IndexedField,
  IndexedTable,
  ReadTables,
  Row,
  RowChange,
  SyncedTable,
  TableName,
} from './tables.ts'

/** Progress of a long recalculation, for a "rebuilding your library" screen. */
export interface RebuildProgress {
  done: number
  total: number
}

/**
 * A long write (recalculating a deck's schedules): it reports how far it is and stops once the
 * signal is aborted, by throwing `CancelledError`, which rolls the transaction back whole.
 */
export interface WriteRun {
  /**
   * Reports how far the run is, then gives other work its turn (a store's work is synchronous,
   * so a cancel reaches the run only then): check the signal after it.
   */
  progress(progress: RebuildProgress): Promise<void>
  readonly signal: { readonly aborted: boolean }
}

/** A run cancelled by its caller (`WriteRun.signal`): nothing it did is kept. */
export class CancelledError extends Error {
  override name = 'CancelledError'
  constructor() {
    super('Cancelled')
  }
}

/** Tables commands write: the derived ones are only ever computed (`derive`). */
export type WritableTable = Exclude<TableName, DerivedTable>

/**
 * One atomic unit of change. Reads inside see its own writes. Every synced row it writes takes
 * the transaction's HLC and becomes this device's change to push; at commit, the derived tables
 * follow (`derive`), in the same SQLite transaction.
 *
 * The callback may await the store and local services, never the network (a command's network
 * calls go in its `prepare` step): the transaction holds the database until it resolves.
 */
export interface Transaction extends ReadTables {
  put<T extends WritableTable>(table: T, row: Row<T>): Promise<void>
  putMany<T extends WritableTable>(table: T, rows: readonly Row<T>[]): Promise<void>
  /** Merges `change` into the row and returns it; undefined, writing nothing, when there's none. */
  patch<T extends WritableTable>(
    table: T,
    id: string,
    change: Partial<Row<T>>,
  ): Promise<Row<T> | undefined>
  delete<T extends WritableTable>(table: T, id: string): Promise<void>
  /**
   * Removes for good, in bulk: every row of `table` whose `field` (its id, or an indexed field) is
   * one of `values`, keeping nothing of them (no row changes, so nothing to undo). A synced
   * table's rows leave graves, so the removal syncs. The derived tables are computed again from
   * the rows as the transaction ends. Returns how many rows went.
   */
  removeAll<T extends WritableTable>(
    table: T,
    field: 'id' | (T extends IndexedTable ? IndexedField<T> : never),
    values: readonly string[],
  ): Promise<number>
  /** The rows written so far, each once: as it was before the transaction, as it is now. */
  changes(): RowChange[]
}

export interface TransactionOptions {
  /** The HLC its synced writes take (the command run's). Required to write a synced table. */
  hlc?: string
  /** Run everything, then roll back. Used by `bus.preview` and to check proposals. */
  dryRun?: boolean
  /** The command run it's for, when long: `derive` reports its progress and honours its signal. */
  run?: WriteRun
}

export interface TransactionResult<R> {
  result: R
  /** The rows it wrote (synced and device tables), each as it was before and is after. */
  changes: RowChange[]
}

export interface StoreChange {
  tables: ReadonlySet<TableName>
  /** True when every table may have changed (a download, a library replaced). */
  reset?: boolean
}

/** A synced row as it travels: the HLC of its last write, and its content (null: removed). */
export interface SyncRow<T extends SyncedTable = SyncedTable> {
  table: T
  id: string
  hlc: string
  row: Row<T> | null
}

/** A synced row's place in `Store.syncedRows`' order, to page on after. */
export interface SyncedKey {
  table: SyncedTable
  id: string
}

/**
 * A library's database (SQLite on every platform, tests included): the synced tables, this
 * device's tables, the derived tables, and a few named values (`meta`).
 *
 * Rules every backend follows:
 * - Transactions, merges and loads run one at a time, each atomic.
 * - Methods that write or wait for the queue can't be called from inside a transaction's
 *   callback: inside it, read and write through the transaction.
 * - Strings compare by UTF-16 code units (JavaScript's `<`), in `range` ordering and cursors.
 * - A synced row's newest write wins: `merge` keeps whichever of two versions has the higher
 *   HLC, removals included (a removed synced row leaves its HLC behind).
 */
export interface Store extends ReadTables {
  /** Commits if `fn` resolves, rolls back if it throws (or always, with `dryRun`). */
  transaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<TransactionResult<R>>
  /**
   * Rows from the server: each one newer than this device's version (or its removal) replaces
   * it, and is no longer this device's change to push; the others change nothing. Atomic, with
   * `derive`. Returns how many it applied.
   *
   * `derive: false`, for a large download: the rows only, no `derive` and nothing said to
   * subscribers; the caller has marked the derived tables stale (`markDerivedStale`) and
   * computes them again once it's done (`rebuildDerived`).
   */
  merge(
    rows: readonly SyncRow[],
    options?: {
      run?: WriteRun
      derive?: boolean
      /** Called every thousand rows or so, with how many are in: a large merge's progress. */
      progress?: (rows: number) => void
    },
  ): Promise<number>
  /**
   * This device's changes not pushed yet, about `maxBytes` of them (at least one when there's
   * any), in `syncedTables` order then by id; after `after`, to read the next ones before these
   * are pushed.
   */
  pending(options: { maxBytes: number; after?: SyncedKey }): Promise<SyncRow[]>
  /** How many rows are this device's changes not pushed yet. */
  pendingCount(): Promise<number>
  /** These rows reached the server: those not written again since stop being pending. */
  pushed(rows: readonly Omit<SyncRow, 'row'>[]): Promise<void>
  /**
   * Every row written at or before `hlc` reached the server (an upload sent the library as it was
   * when it began): those stop being pending; later writes stay.
   */
  pushedUpTo(hlc: string): Promise<void>
  /**
   * Every synced row, removals included, in `syncedTables` order then by id, after `after`, about
   * `maxBytes` of them (at least one when there's any): an upload, a library file.
   */
  syncedRows(page: { after?: SyncedKey; maxBytes: number }): Promise<SyncRow[]>
  /**
   * Every synced row becomes this device's change to push, as in a library that never synced, and
   * the removals' traces go (the library left its account: wherever it syncs next has none of it).
   */
  markUnpushed(): Promise<void>
  /**
   * Empties the synced and derived tables (a download from the server starts over); this
   * device's tables and meta stay.
   */
  clearSynced(): Promise<void>
  /**
   * Writes rows as they are, whatever is here (a library file's), each this device's change to
   * push when `pending`. Atomic, with `derive`.
   */
  load(rows: readonly SyncRow[], options: { pending: boolean }): Promise<void>
  /** The highest HLC of any synced row or removal: where a restarted device's clock carries on. */
  lastHlc(): Promise<string | undefined>
  /** Computes the derived tables again from the synced ones (`rebuildDerived`). */
  rebuildDerived(options?: { onProgress?: (progress: RebuildProgress) => void }): Promise<void>
  /** The `DERIVED_VERSION` the derived tables were computed with (a new database's: the current). */
  derivedVersion(): Promise<number>
  /**
   * Records that the derived tables are behind the rows (`derivedVersion` 0): a start computes
   * them again, should `rebuildDerived` not come first (a download cut short).
   */
  markDerivedStale(): Promise<void>
  meta(key: string): Promise<JsonValue | undefined>
  /** Sets (or, with `undefined`, removes) a named value. */
  setMeta(key: string, value: JsonValue | undefined): Promise<void>
  /**
   * Called after every commit that changed rows. Returns an unsubscribe function. A listener that
   * throws doesn't affect the commit or the other listeners.
   */
  subscribe(listener: (change: StoreChange) => void): () => void
}
