import { eventCatalog, type KeikoEvent } from './catalog.ts'

type Batch = Extract<KeikoEvent, { type: 'ImportBatchAdded' }>

/**
 * The row events an import batch stands for, in order: each with the batch's envelope, its own
 * entity and data, and its position in the run (`meta.index`), as the import would have emitted
 * them one by one.
 */
export function batchRows(event: Batch): KeikoEvent[] {
  return event.data.rows.map(
    (row, i) =>
      ({
        ...event,
        id: `${event.id}.${i}`,
        type: row.type,
        version: eventCatalog[row.type].version,
        entity: { kind: eventCatalog[row.type].entity, id: row.id },
        data: row.data,
        meta: { ...event.meta, index: row.index },
      }) as KeikoEvent,
  )
}

/** How many row events `event` stands for: a batch's rows, or itself (progress counts these). */
export function rowCount(event: { type: string; data?: unknown }): number {
  return event.type === 'ImportBatchAdded' ? (event.data as Batch['data']).rows.length : 1
}
