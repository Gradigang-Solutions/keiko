import { batchRows } from '../events/batch.ts'
import type { EventType, KeikoEvent } from '../events/catalog.ts'
import { batchRowTypes } from '../events/import.ts'
import type { TableName, WriteTables } from './tables.ts'

/** Progress of a long rebuild, for a "rebuilding your library" screen. */
export interface RebuildProgress {
  done: number
  total: number
}

/**
 * The command run a transaction's projections work for, when one is long (recalculating a
 * deck's schedules): they report how far they are and stop once the signal is aborted, by
 * throwing `CancelledError`, which rolls the transaction back whole.
 */
export interface ProjectionRun {
  /**
   * Reports how far the run is, then gives other work its turn (a store's work is synchronous,
   * so a cancel reaches the run only then): check the signal after it.
   */
  progress(progress: RebuildProgress): Promise<void>
  readonly signal: { readonly aborted: boolean }
}

/** A run cancelled by its caller (`ProjectionRun.signal`): nothing it did is kept. */
export class CancelledError extends Error {
  override name = 'CancelledError'
  constructor() {
    super('Cancelled')
  }
}

/**
 * Turns events into current state. Projections are the only code that writes to tables, and the
 * same projection code builds the in-memory, SQLite and Postgres tables. `apply` must only
 * depend on the event and the tables: no clock, no randomness, no services.
 */
export interface Projection {
  readonly name: string
  /**
   * What this code builds. Bump it when it builds something different from the same events;
   * devices then rebuild this projection alone (`Store.rebuildProjections`).
   */
  readonly version: number
  /** The tables it writes: each table has exactly one owning projection. */
  readonly tables: readonly TableName[]
  readonly handles: readonly EventType[]
  /**
   * Reads only the event and its own tables, unless it defines `rebuild`: then it may read other
   * projections' tables (it runs after them), and a rebuild recomputes it from those tables
   * instead of replaying the log.
   */
  apply(event: KeikoEvent, tables: WriteTables, run?: ProjectionRun): Promise<void>
  rebuild?(tables: WriteTables, progress: (progress: RebuildProgress) => void): Promise<void>
}

/**
 * A projection. One that handles any of the rows an import batch holds (`ImportBatchAdded`)
 * handles the batch too: each row it handles in turn, or all of them at once with `applyBatch`,
 * which must reach the same state (the storage contract checks it).
 */
export function defineProjection<const E extends EventType>(definition: {
  name: string
  version: number
  tables: readonly TableName[]
  handles: readonly E[]
  apply(
    event: Extract<KeikoEvent, { type: E }>,
    tables: WriteTables,
    run?: ProjectionRun,
  ): Promise<void>
  /** An import batch's rows this projection handles, in order, in bulk. */
  applyBatch?(
    rows: readonly Extract<KeikoEvent, { type: E }>[],
    tables: WriteTables,
    run?: ProjectionRun,
  ): Promise<void>
  rebuild?(tables: WriteTables, progress: (progress: RebuildProgress) => void): Promise<void>
}): Projection {
  const { applyBatch, ...rest } = definition
  const handled = new Set<string>(definition.handles)
  if (!definition.handles.some((type) => batchRowTypes.has(type))) return rest as Projection
  return {
    ...rest,
    handles: [...definition.handles, 'ImportBatchAdded'],
    async apply(event, tables, run) {
      if (event.type !== 'ImportBatchAdded') return definition.apply(event as never, tables, run)
      const rows = batchRows(event).filter((row) => handled.has(row.type)) as never[]
      if (applyBatch) return applyBatch(rows, tables, run)
      for (const row of rows) await definition.apply(row, tables, run)
    },
  }
}
