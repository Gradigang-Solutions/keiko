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

export interface RebuildProgress {
  done: number
  total: number
}

export interface WriteRun {
  // A store's work is synchronous, so a cancel reaches the run only here: check the signal after.
  progress(progress: RebuildProgress): Promise<void>
  readonly signal: { readonly aborted: boolean }
}

export class CancelledError extends Error {
  override name = 'CancelledError'
  constructor() {
    super('Cancelled')
  }
}

export type WritableTable = Exclude<TableName, DerivedTable>

// The callback may await the store, never the network: the transaction holds the database
// until it resolves.
export interface Transaction extends ReadTables {
  put<T extends WritableTable>(table: T, row: Row<T>): Promise<void>
  putMany<T extends WritableTable>(table: T, rows: readonly Row<T>[]): Promise<void>
  patch<T extends WritableTable>(
    table: T,
    id: string,
    change: Partial<Row<T>>,
  ): Promise<Row<T> | undefined>
  delete<T extends WritableTable>(table: T, id: string): Promise<void>
  removeAll<T extends WritableTable>(
    table: T,
    field: 'id' | (T extends IndexedTable ? IndexedField<T> : never),
    values: readonly string[],
  ): Promise<number>
  changes(): RowChange[]
  step(): RowChange[]
}

interface TransactionOptions {
  hlc?: string
  dryRun?: boolean
  run?: WriteRun
}

interface TransactionResult<R> {
  result: R
  changes: RowChange[]
}

export interface StoreChange {
  tables: ReadonlySet<TableName>
  reset?: boolean
}

export interface SyncRow<T extends SyncedTable = SyncedTable> {
  table: T
  id: string
  hlc: string
  row: Row<T> | null
}

export interface SyncedKey {
  table: SyncedTable
  id: string
}

// Strings compare by UTF-16 code units (JavaScript's `<`) in ranges and cursors. Methods that
// write or wait can't be called inside a transaction's callback.
export interface Store extends ReadTables {
  transaction<R>(
    fn: (tx: Transaction) => Promise<R>,
    options?: TransactionOptions,
  ): Promise<TransactionResult<R>>
  merge(
    rows: readonly SyncRow[],
    options?: {
      run?: WriteRun
      derive?: boolean
      progress?: (rows: number) => void
    },
  ): Promise<number>
  pending(options: { maxBytes: number; after?: SyncedKey }): Promise<SyncRow[]>
  pendingCount(): Promise<number>
  pushed(rows: readonly Omit<SyncRow, 'row'>[]): Promise<void>
  pushedUpTo(hlc: string): Promise<void>
  syncedRows(page: { after?: SyncedKey; maxBytes: number }): Promise<SyncRow[]>
  markUnpushed(): Promise<void>
  clearSynced(): Promise<void>
  load(rows: readonly SyncRow[], options: { pending: boolean }): Promise<void>
  lastHlc(): Promise<string | undefined>
  rebuildDerived(options?: { onProgress?: (progress: RebuildProgress) => void }): Promise<void>
  derivedVersion(): Promise<number>
  markDerivedStale(): Promise<void>
  meta(key: string): Promise<JsonValue | undefined>
  setMeta(key: string, value: JsonValue | undefined): Promise<void>
  subscribe(listener: (change: StoreChange) => void): () => void
}
