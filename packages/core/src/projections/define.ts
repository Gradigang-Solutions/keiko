import type { EventType, KeikoEvent } from '../events/catalog.ts'
import type { WriteTables } from './tables.ts'

/**
 * Turns events into current state. Projections are the only code that writes to tables, and the
 * same projection code builds the in-memory, Dexie, SQLite and Postgres tables. `apply` must only
 * depend on the event and the tables: no clock, no randomness, no services.
 */
export interface Projection {
  readonly name: string
  readonly handles: readonly EventType[]
  apply(event: KeikoEvent, tables: WriteTables): Promise<void>
}

export function defineProjection<const E extends EventType>(definition: {
  name: string
  handles: readonly E[]
  apply(event: Extract<KeikoEvent, { type: E }>, tables: WriteTables): Promise<void>
}): Projection {
  return definition as Projection
}
