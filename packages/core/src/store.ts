import type { KeikoEvent } from './events/catalog.ts'
import type { ReadTables, TableName } from './projections/tables.ts'

/**
 * One atomic unit of change. Commands write only by appending events; the store validates each
 * event and runs the projections in the same transaction, so tables and the log never disagree.
 * Reads inside a transaction see its own uncommitted changes.
 */
export interface Transaction extends ReadTables {
  append(event: KeikoEvent): Promise<void>
  /** Events appended so far in this transaction. */
  readonly appended: readonly KeikoEvent[]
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
  /** True when the store was rebuilt by `reset` (every table may have changed). */
  reset?: boolean
}

/**
 * Storage behind an interface: in-memory for tests, Dexie on web, SQLite on mobile, Postgres on
 * the server. Transactions run one at a time; don't start one from inside another (nested
 * commands share their parent's transaction instead).
 */
export interface Store extends ReadTables {
  /** Commits if `fn` resolves, rolls back if it throws (or always, with `dryRun`). */
  transaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<TransactionResult<R>>
  /** The local event log, in append order. */
  events(): Promise<readonly KeikoEvent[]>
  /**
   * Atomically replaces everything with the state built from `events` (projections rerun from
   * scratch). Used by sync: after a rebase, local state is the server's events plus the
   * replayed pending ones. Waits for running transactions; notifies subscribers.
   */
  reset(events: readonly KeikoEvent[]): Promise<void>
  /** Called after every commit that appended events. Returns an unsubscribe function. */
  subscribe(listener: (change: StoreChange) => void): () => void
}
